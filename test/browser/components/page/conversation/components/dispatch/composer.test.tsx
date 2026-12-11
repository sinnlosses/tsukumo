import { EditorView } from "@codemirror/view"
import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { Composer } from "../../../../../../../src/browser/components/page/conversation/components/dispatch/composer.tsx"
import { saveSessionDraft } from "../../../../../../../src/browser/components/page/conversation/domain/composer-draft-storage.ts"
import { useComposerDraft } from "../../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import { useInquiryDraft } from "../../../../../../../src/browser/components/page/conversation/stores/inquiry-draft.ts"
import { useInquiryJump } from "../../../../../../../src/browser/stores/inquiry-jump.ts"
import type { CharacterInfo } from "../../../../../../../src/shared/character-pack/character.ts"
import { FRAME_ERROR_REASON } from "../../../../../../../src/shared/frame-error-reason.ts"
import type { StampedPendingAsk } from "../../../../../../../src/shared/session-driver/pending-ask.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../src/shared/session/session-state.ts"
import { characterInfo, characterPackName } from "../../../../../../fixture/character.ts"
import { checkedSessionId } from "../../../../../../fixture/session-id.ts"
import { checkedTaskId } from "../../../../../../fixture/task-id.ts"
import { typedElement } from "../../../../../../typed-element.ts"
import { stubImageDecoding } from "../../../../../image-decoding.ts"
import { createTestQueryClient } from "../../../../../query-client.tsx"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../../../../rpc-fetch-stub.ts"
import { type CommandSpy, putSession, putState, stateWith } from "../../../../../session-store.ts"

const FIXTURE_CHARACTER: CharacterInfo = characterInfo({
  pack: characterPackName("fictional-pack"),
  name: "架空の名前",
  expressions: [],
  editable: false,
})

// 架空の質問（答え待ち。入力欄は「答えを書く場所」に変わる）。
const QUESTION_PENDING = {
  kind: "question",
  id: "ask-question",
  questions: [
    {
      header: "架空の選択",
      text: "架空の質問",
      multiSelect: false,
      options: [{ label: "A案", description: "架空の説明A", preview: undefined }],
    },
  ],
  briefs: [],
  imageSizes: [],
  unshelvedImages: [],
  askedAt: 0,
} satisfies StampedPendingAsk

// 架空の許可要求（答え待ち。入力欄はふつうの下書きのまま）。
const PERMISSION_PENDING = {
  kind: "permission",
  id: "ask-1",
  toolName: "Bash",
  input: {},
  askedAt: 0,
} satisfies StampedPendingAsk

// 架空のファイル一覧（`@` 補完が引く手続き `repository.listFiles` の代役）。
const FIXTURE_FILE_PATHS = [
  "src/browser/features/festival/composer.tsx",
  "src/browser/features/festival/file-suggestions.tsx",
  "src/cli.ts",
]

let fetchStub: RpcFetchStub | undefined = undefined

let restorePhoneWidth: (() => void) | undefined

/** ビューポートが狭い画面（760px 以下）に当たる、という答えを `matchMedia` に返させる。 */
function stubPhoneWidth(): void {
  const spy = vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    matches: true,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
  restorePhoneWidth = () => {
    spy.mockRestore()
  }
}

afterEach(() => {
  restorePhoneWidth?.()
  restorePhoneWidth = undefined
  vi.unstubAllGlobals()
  localStorage.clear()
  cleanup()
  // 組み立て中の答えはモジュール単位で残るので、次のテストへ持ち越さない。
  useInquiryDraft.setState(useInquiryDraft.getInitialState(), true)
  useInquiryJump.setState(useInquiryJump.getInitialState(), true)
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
  fetchStub?.restore()
  fetchStub = undefined
})

/** ファイル一覧の手続きを、架空の一覧を返す代役に差し替える（呼ばれた手続きは代役が記録する）。 */
function stubFileListFetch(
  paths: readonly string[] = FIXTURE_FILE_PATHS,
  omittedCount: number = 0,
): void {
  fetchStub = stubRpcFetch(() => rpcOutput({ paths, omittedCount }))
}

/** 呼ばれた手続きの名前（古い順）。 */
function fetchedProcedures(): readonly string[] {
  return (fetchStub?.calls() ?? []).map((call) => call.procedure)
}

// `@` 補完は `useQuery`（`FileSuggestions`）で一覧を取るので `QueryClientProvider` が要る。
// キャッシュはテストをまたがせないので、テストごとに新しい `QueryClient` を作る。
function renderComposer(
  stateOverrides: Partial<SessionState> = {},
  dispatch: CommandSpy = () => {},
): void {
  putSession({ ...INITIAL_SESSION_STATE, ...stateOverrides }, dispatch)
  const client = createTestQueryClient()
  render(
    <QueryClientProvider client={client}>
      <Composer />
    </QueryClientProvider>,
  )
}

function textArea(): HTMLTextAreaElement {
  return typedElement(
    screen.getByPlaceholderText(/依頼を書く/),
    HTMLTextAreaElement,
    "依頼の入力欄",
  )
}

describe("Composer", () => {
  it("(3) Enter 単独（preventDefault もしない）と、IME の変換確定中の Command+Enter は送らない（isComposing・確定のあとに届く keyCode 229）", () => {
    const calls: unknown[] = []
    renderComposer({}, (command) => calls.push(command))

    fireEvent.change(textArea(), { target: { value: "架空の依頼" } })
    expect(fireEvent.keyDown(textArea(), { key: "Enter" })).toBe(true)
    fireEvent.keyDown(textArea(), { key: "Enter", metaKey: true, isComposing: true })
    fireEvent.keyDown(textArea(), { key: "Enter", metaKey: true, keyCode: 229 })

    expect(calls).toEqual([])
    expect(textArea().value).toBe("架空の依頼")
  })

  it("(6) 候補が出ている間は ↓・Ctrl+N で次へ、↑・Ctrl+P で前へ回る。Meta 併用の Ctrl+N は見ない", () => {
    renderComposer({
      slashCommands: ["alpha", "beta"],
      commandDescriptions: [
        { name: "alpha", description: undefined },
        { name: "beta", description: undefined },
      ],
    })

    fireEvent.change(textArea(), { target: { value: "/" } })

    const selected = (): string | undefined =>
      screen.getAllByRole("listitem").find((item) => item.className.includes("is-selected"))
        ?.textContent

    expect(selected()).toBe("/alpha")

    const forward = fireEvent.keyDown(textArea(), { key: "n", ctrlKey: true })
    expect(forward).toBe(false) // preventDefault が呼ばれた
    expect(selected()).toBe("/beta")

    const backward = fireEvent.keyDown(textArea(), { key: "p", ctrlKey: true })
    expect(backward).toBe(false)
    expect(selected()).toBe("/alpha")

    expect(fireEvent.keyDown(textArea(), { key: "ArrowDown" })).toBe(false)
    expect(selected()).toBe("/beta")
    fireEvent.keyDown(textArea(), { key: "n", ctrlKey: true })
    expect(selected()).toBe("/alpha")
    fireEvent.keyDown(textArea(), { key: "ArrowUp" })
    expect(selected()).toBe("/beta")

    expect(fireEvent.keyDown(textArea(), { key: "n", ctrlKey: true, metaKey: true })).toBe(true)
    expect(selected()).toBe("/beta")
  })

  it("候補が出ていないときは Ctrl+N / Ctrl+P は何もしない（preventDefault も呼ばない）", () => {
    const calls: unknown[] = []
    renderComposer({}, (command) => calls.push(command))

    fireEvent.change(textArea(), { target: { value: "架空の依頼" } })

    const forward = fireEvent.keyDown(textArea(), { key: "n", ctrlKey: true })
    const backward = fireEvent.keyDown(textArea(), { key: "p", ctrlKey: true })

    expect(forward).toBe(true) // preventDefault は呼ばれない
    expect(backward).toBe(true)
    expect(calls).toEqual([])
    expect(textArea().value).toBe("架空の依頼")
  })

  it("「コマンドを補完する」は空の入力欄に `/` を打ち、コマンドの候補が開く（送信しない）", () => {
    const calls: unknown[] = []
    renderComposer({ slashCommands: ["clear"] }, (command) => calls.push(command))

    fireEvent.click(screen.getByRole("button", { name: "コマンドを補完する" }))

    expect(textArea().value).toBe("/")
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["/clear"])
    expect(calls).toEqual([])
  })

  it("狭い画面の ＋ は3行の面を開き、「/ コマンド」は `/` を打って面を閉じる", () => {
    stubPhoneWidth()
    renderComposer({ slashCommands: ["clear"] })

    fireEvent.click(screen.getByRole("button", { name: "添える" }))
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(
      expect.arrayContaining(["画像を添える", "/ コマンド", "@ ファイル"]),
    )
    fireEvent.click(screen.getByRole("button", { name: "/ コマンド" }))

    expect(textArea().value).toBe("/")
    expect(screen.queryByRole("button", { name: "@ ファイル" })).toBeNull()
  })

  it("狭い画面の ＋ の面は Esc で何もせず閉じる", () => {
    stubPhoneWidth()
    renderComposer()

    fireEvent.click(screen.getByRole("button", { name: "添える" }))
    fireEvent.keyDown(screen.getByRole("button", { name: "@ ファイル" }), { key: "Escape" })

    expect(screen.queryByRole("button", { name: "@ ファイル" })).toBeNull()
    expect(textArea().value).toBe("")
  })

  it("「ファイルを補完する」は語の途中なら空白を挟んで `@` を打ち、ファイルの候補が開く", async () => {
    stubFileListFetch()
    renderComposer()

    fireEvent.change(textArea(), { target: { value: "架空の依頼", selectionStart: 5 } })
    fireEvent.click(screen.getByRole("button", { name: "ファイルを補完する" }))

    expect(textArea().value).toBe("架空の依頼 @")
    await waitFor(() => {
      expect(screen.getAllByRole("listitem")).toHaveLength(FIXTURE_FILE_PATHS.length)
    })
  })

  it("@ で git 管理下のファイルの候補が出て、Tab で `@<パス> ` が入り送信しない", async () => {
    stubFileListFetch()
    const calls: unknown[] = []
    renderComposer({}, (command) => calls.push(command))

    fireEvent.change(textArea(), { target: { value: "@src/browser/fe" } })

    await waitFor(() => {
      expect(screen.getAllByRole("listitem")).toHaveLength(2)
    })
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "src/browser/features/festival/composer.tsx",
      "src/browser/features/festival/file-suggestions.tsx",
    ])
    expect(screen.queryByText(/一部のみ/)).toBeNull()

    fireEvent.keyDown(textArea(), { key: "Tab" })

    expect(textArea().value).toBe("@src/browser/features/festival/composer.tsx ")
    expect(calls).toEqual([])
  })

  it("一覧が一部だけ（サーバが件数で落とした）なら候補の末尾に一言が出る。一言は選べる候補に数えない", async () => {
    stubFileListFetch(FIXTURE_FILE_PATHS, 7)
    renderComposer()

    fireEvent.change(textArea(), { target: { value: "@src/cli" } })

    expect(await screen.findByText("一部のみ（ほか 7 件は候補に出ません）")).toBeTruthy()
    fireEvent.keyDown(textArea(), { key: "ArrowDown" })
    fireEvent.keyDown(textArea(), { key: "Tab" })

    expect(textArea().value).toBe("@src/cli.ts ")
  })

  it("一覧は1回だけ取りに行く（打鍵ごとに取り直さない）", async () => {
    stubFileListFetch()
    renderComposer()

    fireEvent.change(textArea(), { target: { value: "@src" } })
    await waitFor(() => {
      expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0)
    })
    fireEvent.change(textArea(), { target: { value: "@src/cli" } })
    await waitFor(() => {
      expect(screen.getAllByRole("listitem")).toHaveLength(1)
    })

    expect(fetchedProcedures()).toEqual(["repository/listFiles"])
  })

  it("キャレットが文の途中にあっても、その位置の @ だけを置き換える", async () => {
    stubFileListFetch()
    renderComposer()

    // 「@src/cli」の直後（8文字目）にキャレットがある状態。
    fireEvent.change(textArea(), { target: { value: "@src/cli と書いた", selectionStart: 8 } })
    await waitFor(() => {
      expect(screen.getAllByRole("listitem")).toHaveLength(1)
    })

    fireEvent.keyDown(textArea(), { key: "Tab" })

    // すぐ後ろがすでに空白なので、空白を2つ並べない。
    expect(textArea().value).toBe("@src/cli.ts と書いた")
    expect(textArea().selectionStart).toBe(11)
  })

  it("/ の補完が出ている間はファイルの一覧を取りに行かない（候補は同時に出ない）", () => {
    stubFileListFetch()
    renderComposer({
      slashCommands: ["clear"],
      commandDescriptions: [{ name: "clear", description: undefined }],
    })

    fireEvent.change(textArea(), { target: { value: "/cl" } })

    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["/clear"])
    expect(fetchedProcedures()).toEqual([])
  })

  it("答え待ちがある間は @ の候補も出さない", () => {
    stubFileListFetch()
    renderComposer({ pending: [PERMISSION_PENDING] })

    fireEvent.change(textArea(), { target: { value: "@src" } })

    expect(screen.queryAllByRole("listitem")).toHaveLength(0)
    expect(fetchedProcedures()).toEqual([])
  })

  it("質問が出ている間は、帯とプレースホルダが「答えを書く場所」に変わる", () => {
    renderComposer({ character: FIXTURE_CHARACTER, pending: [QUESTION_PENDING] })

    expect(
      screen.getByText("架空の名前 が質問しています。選択肢から選ぶか、ここに書いて答えられます"),
    ).toBeDefined()
    expect(screen.getByPlaceholderText("選択肢以外の答えを書く…")).toBeDefined()
    expect(screen.queryByPlaceholderText(/依頼を書く/)).toBeNull()
  })

  it("狭い画面では、質問が出ている間もお伺いの帯を出さず、プレースホルダは「答えを書くか、上で選ぶ」になる", () => {
    stubPhoneWidth()
    renderComposer({ character: FIXTURE_CHARACTER, pending: [QUESTION_PENDING] })

    expect(screen.queryByRole("button", { name: "選択肢へ" })).toBeNull()
    expect(screen.queryByText(/質問しています/)).toBeNull()
    expect(screen.getByPlaceholderText("答えを書くか、上で選ぶ")).toBeDefined()
  })

  it("許可を待っている間は、帯だけ出て入力欄はふつうの下書きのまま", () => {
    renderComposer({ character: FIXTURE_CHARACTER, pending: [PERMISSION_PENDING] })

    expect(screen.getByText("↓ 架空の名前 が実行の許可を待っています")).toBeDefined()
    expect(screen.getByPlaceholderText(/依頼を書く/)).toBeDefined()
  })

  it("帯の「選択肢へ」は、お伺いのカードへフォーカスを移す通知を出す", () => {
    renderComposer({ pending: [PERMISSION_PENDING] })

    fireEvent.click(screen.getByRole("button", { name: "選択肢へ" }))

    expect(useInquiryJump.getState().jump).toEqual({ signal: 1, focus: true })
  })

  it("`/clear` に続けて文を書いて送ろうとすると、送らずに文を残し、帯で知らせる", () => {
    const calls: unknown[] = []
    renderComposer({}, (command) => calls.push(command))

    fireEvent.change(textArea(), { target: { value: "/clear 続きの架空の文" } })
    fireEvent.keyDown(textArea(), { key: "Enter", metaKey: true })

    expect(calls).toEqual([])
    expect(textArea().value).toBe("/clear 続きの架空の文")
    expect(screen.getByText(/\/clear のあとの文は捨てられるので、送っていません/)).toBeDefined()

    fireEvent.change(textArea(), { target: { value: "/clear" } })

    expect(screen.queryByText(/捨てられるので、送っていません/)).toBeNull()

    fireEvent.keyDown(textArea(), { key: "Enter", metaKey: true })

    expect(calls).toEqual([
      { procedure: "session.prompt", text: "/clear", images: [], routing: "aside-when-background" },
    ])
  })

  it("狭い画面で送ると入力欄からフォーカスが外れる", () => {
    stubPhoneWidth()
    renderComposer()
    textArea().focus()

    fireEvent.change(textArea(), { target: { value: "架空の依頼" } })
    fireEvent.keyDown(textArea(), { key: "Enter", metaKey: true })

    expect(textArea().value).toBe("")
    expect(document.activeElement).not.toBe(textArea())
  })

  it("広い画面で送ると入力欄にフォーカスが残る", () => {
    renderComposer()
    textArea().focus()

    fireEvent.change(textArea(), { target: { value: "架空の依頼" } })
    fireEvent.keyDown(textArea(), { key: "Enter", metaKey: true })

    expect(textArea().value).toBe("")
    expect(document.activeElement).toBe(textArea())
  })

  it("添えられないファイルを選ぶと入力欄のそばに件数と理由が1行出て、字を打つと消える", async () => {
    renderComposer()
    const fileInput = typedElement(
      document.querySelector('input[type="file"]'),
      HTMLInputElement,
      "画像を選ぶ入力",
    )

    fireEvent.change(fileInput, {
      target: { files: [new File(["架空のメモ"], "memo.txt", { type: "text/plain" })] },
    })
    const notice = await screen.findByText("1件は添えていません（読めない種類か 5 MiB 超）")
    expect(notice.getAttribute("role")).toBe("status")

    fireEvent.change(textArea(), { target: { value: "架" } })

    expect(screen.queryByText(/添えていません/)).toBeNull()
  })

  describe("画像のドロップ", () => {
    const PNG = new File(["架空の画像"], "fictional.png", { type: "image/png" })

    function dropFiles(target: Element): void {
      fireEvent.drop(target, { dataTransfer: { types: ["Files"], files: [PNG] } })
    }

    it("道具の行に落とした画像も、札として添わる", async () => {
      stubImageDecoding("data:image/webp;base64,AAAA")
      renderComposer()

      dropFiles(screen.getByRole("button", { name: "コマンドを補完する" }))

      expect(await screen.findAllByAltText("添えた画像")).toHaveLength(1)
    })

    it("マークダウンの面に落とした画像は、字として入らずに札として添わる", async () => {
      stubImageDecoding("data:image/webp;base64,AAAA")
      renderComposer()
      fireEvent.click(screen.getByRole("button", { name: "マークダウンエディタで書く" }))
      const editor = await waitFor(() =>
        typedElement(document.querySelector(".cm-editor"), HTMLElement, "マークダウンの面"),
      )

      dropFiles(typedElement(editor.querySelector(".cm-content"), HTMLElement, "面の本文"))

      expect(await screen.findAllByAltText("添えた画像")).toHaveLength(1)
      expect(EditorView.findFromDOM(editor)?.state.doc.toString()).toBe("")
    })
  })

  it("道具の行の「新規」を押すと新しいセッションを始める", () => {
    const calls: unknown[] = []
    renderComposer({}, (command) => calls.push(command))

    const button = screen.getByRole("button", { name: "新しいセッションを始める" })
    expect(button.getAttribute("title")).toBe("新しいセッションを始める")
    fireEvent.click(button)

    expect(calls).toEqual([{ procedure: "session.startNewSession" }])
  })

  it("ターンの最中は「新規」を押せず、理由が title に付く", () => {
    const calls: unknown[] = []
    renderComposer({ turn: { kind: "running", startedAt: 0 } }, (command) => calls.push(command))

    const button = screen.getByRole("button", { name: "新しいセッションを始める" })
    expect(button.getAttribute("aria-disabled")).toBe("true")
    expect(button.getAttribute("title")).toBe(FRAME_ERROR_REASON.sessionSwitchDuringTurn)
    fireEvent.click(button)

    expect(calls).toEqual([])
  })

  it("保存済みの下書きがある会話でマウントすると、欄にその文面が出る", () => {
    saveSessionDraft(checkedSessionId("a"), { text: "保存済みの文面", caret: 3 })
    renderComposer({ session: { kind: "identified", sessionId: checkedSessionId("a") } })
    expect(textArea().value).toBe("保存済みの文面")
  })

  it("質問に答えている間に入力欄へ字が入ると、単一選択で選んでいた札の選択が外れる", () => {
    renderComposer({ pending: [QUESTION_PENDING], turn: { kind: "running", startedAt: 0 } })
    useInquiryDraft.setState({
      draft: {
        pendingId: "ask-question",
        answer: { index: 0, selections: [["A案"]], writtenAnswers: [], entrusted: [] },
      },
    })

    fireEvent.change(screen.getByPlaceholderText("選択肢以外の答えを書く…"), {
      target: { value: "架空の自由な答え" },
    })

    expect(useInquiryDraft.getState().draft?.answer.selections).toEqual([[]])
  })

  it("質問に答えている間の Command+Enter は、依頼ではなく自由入力の答えとして届く", () => {
    const calls: unknown[] = []
    renderComposer(
      // 質問を待っている間もターンは進行中（SDK が答えを待って止まっている）。
      { pending: [QUESTION_PENDING], turn: { kind: "running", startedAt: 0 } },
      (command) => calls.push(command),
    )

    const answerArea = typedElement(
      screen.getByPlaceholderText("選択肢以外の答えを書く…"),
      HTMLTextAreaElement,
      "自由記述の答えの入力欄",
    )
    fireEvent.change(answerArea, { target: { value: "架空の自由な答え" } })
    fireEvent.keyDown(answerArea, { key: "Enter", metaKey: true })

    expect(calls).toEqual([
      {
        procedure: "session.answer",
        id: "ask-question",
        answer: { kind: "answers", answers: [{ kind: "chosen", labels: ["架空の自由な答え"] }] },
      },
    ])
    expect(
      typedElement(
        screen.getByPlaceholderText("選択肢以外の答えを書く…"),
        HTMLTextAreaElement,
        "送ったあとの自由記述の答えの入力欄",
      ).value,
    ).toBe("")
  })

  describe("中断を押して円が送信に替わった直後", () => {
    const STARTED_AT = 1_000
    const DRAFT = "架空の下書き"

    afterEach(() => {
      vi.useRealTimers()
    })

    /** 実行中に下書きを打って「中断」を押し、同じターンが終わって円が「送信」に替わるところまで進める。 */
    function interruptWithDraft(calls: unknown[]): void {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
      renderComposer({ turn: { kind: "running", startedAt: STARTED_AT } }, (command) =>
        calls.push(command),
      )
      fireEvent.change(textArea(), { target: { value: DRAFT } })
      fireEvent.click(screen.getByRole("button", { name: "中断" }))
      act(() => {
        putState(
          stateWith({
            turn: {
              kind: "finished",
              startedAt: STARTED_AT,
              finishedAt: 2_000,
              ending: { kind: "ended" },
            },
          }),
        )
      })
    }

    it("同じ円をもう一度押しても下書きを送らず、欄に残す", () => {
      const calls: unknown[] = []
      interruptWithDraft(calls)

      fireEvent.click(screen.getByRole("button", { name: "送信" }))

      expect(calls).toEqual([{ procedure: "session.interrupt" }])
      expect(textArea().value).toBe(DRAFT)
    })

    it("800ms 過ぎてからの押下は送る", () => {
      const calls: unknown[] = []
      interruptWithDraft(calls)

      act(() => {
        vi.advanceTimersByTime(800)
      })
      fireEvent.click(screen.getByRole("button", { name: "送信" }))

      expect(calls).toEqual([
        { procedure: "session.interrupt" },
        { procedure: "session.prompt", text: DRAFT, images: [], routing: "aside-when-background" },
      ])
    })

    it("Command+Enter は直後でも送る", () => {
      const calls: unknown[] = []
      interruptWithDraft(calls)

      fireEvent.keyDown(textArea(), { key: "Enter", metaKey: true })

      expect(calls).toEqual([
        { procedure: "session.interrupt" },
        { procedure: "session.prompt", text: DRAFT, images: [], routing: "aside-when-background" },
      ])
    })
  })

  describe("送信を押して円が中断に替わった直後", () => {
    type SendScene = {
      readonly before: Partial<SessionState>
      readonly after: Partial<SessionState>
    }

    const STARTED_AT = 1_000
    const DRAFT = "架空の下書き"
    const FINISHED_TURN = {
      kind: "finished",
      startedAt: STARTED_AT,
      finishedAt: 2_000,
      ending: { kind: "ended" },
    } as const satisfies SessionState["turn"]
    const BACKGROUND_TASKS = [
      { taskId: checkedTaskId("task-1"), kind: "agent", description: "架空の委譲" },
    ] as const satisfies SessionState["backgroundTasks"]
    const NEW_REQUEST = {
      before: { turn: FINISHED_TURN },
      after: { turn: { kind: "running", startedAt: 3_000 } },
    } as const satisfies SendScene
    // バックグラウンドタスクが残っていると依頼は脇の話になり、終わったターンの startedAt を引き継ぐ。
    const ASIDE = {
      before: { turn: FINISHED_TURN, backgroundTasks: BACKGROUND_TASKS },
      after: {
        turn: { kind: "running", startedAt: STARTED_AT },
        backgroundTasks: BACKGROUND_TASKS,
      },
    } as const satisfies SendScene

    afterEach(() => {
      vi.useRealTimers()
    })

    /** 終わったターンのあとで下書きを打って「送信」を押し、サーバが依頼を受けて円が「中断」に替わるところまで進める。 */
    function sendWithDraft(scene: SendScene, calls: unknown[]): void {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
      renderComposer(scene.before, (command) => calls.push(command))
      fireEvent.change(textArea(), { target: { value: DRAFT } })
      fireEvent.click(screen.getByRole("button", { name: "送信" }))
      act(() => {
        putState(stateWith(scene.after))
      })
    }

    it.each([
      ["新しい依頼", NEW_REQUEST],
      ["startedAt を引き継ぐ脇の話", ASIDE],
    ] as const)("%sでは、同じ円をもう一度押しても中断を送らない", (_, scene) => {
      const calls: unknown[] = []
      sendWithDraft(scene, calls)

      fireEvent.click(screen.getByRole("button", { name: "中断" }))

      expect(calls).toEqual([
        { procedure: "session.prompt", text: DRAFT, images: [], routing: "aside-when-background" },
      ])
    })

    it("800ms 過ぎてからの押下は中断を送る", () => {
      const calls: unknown[] = []
      sendWithDraft(ASIDE, calls)

      act(() => {
        vi.advanceTimersByTime(800)
      })
      fireEvent.click(screen.getByRole("button", { name: "中断" }))

      expect(calls).toEqual([
        { procedure: "session.prompt", text: DRAFT, images: [], routing: "aside-when-background" },
        { procedure: "session.interrupt" },
      ])
    })
  })
})
