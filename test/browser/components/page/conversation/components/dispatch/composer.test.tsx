import { EditorView } from "@codemirror/view"
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { saveSessionDraft } from "../../../../../../../src/browser/components/page/conversation/domain/composer-draft-storage.ts"
import { FRAME_ERROR_REASON } from "../../../../../../../src/shared/frame-error-reason.ts"
import { checkedSessionId } from "../../../../../../fixture/session-id.ts"
import { checkedTaskId } from "../../../../../../fixture/task-id.ts"
import { typedElement } from "../../../../../../typed-element.ts"
import { renderComposer, resetComposerTest, textArea } from "../../../../../composer-harness.tsx"
import { stubImageDecoding } from "../../../../../image-decoding.ts"
import { stubPhoneWidth } from "../../../../../phone-width.ts"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../../../../rpc-fetch-stub.ts"
import { PERMISSION_PENDING } from "./composer-pending-harness.ts"

// 架空のファイル一覧（`@` 補完が引く手続き `repository.listFiles` の代役）。
const FIXTURE_FILE_PATHS = [
  "src/browser/features/festival/composer.tsx",
  "src/browser/features/festival/file-suggestions.tsx",
  "src/cli.ts",
]

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  resetComposerTest()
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
    stubPhoneWidth(true, true)
    renderComposer({ slashCommands: ["clear"] })

    fireEvent.click(screen.getByRole("button", { name: "添える" }))
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(
      expect.arrayContaining(["ファイルを添える", "/ コマンド", "@ ファイル"]),
    )
    const sheet = screen.getByRole("group", { name: "添える" })
    expect(within(sheet).getByRole("button", { name: "ファイルを添える" })).toBe(
      document.activeElement,
    )
    fireEvent.click(screen.getByRole("button", { name: "/ コマンド" }))

    expect(textArea().value).toBe("/")
    expect(screen.queryByRole("button", { name: "@ ファイル" })).toBeNull()
  })

  it("狭い画面の ＋ の aria-expanded は面の開閉で替わる", () => {
    stubPhoneWidth(true, true)
    renderComposer()
    const attach = screen.getByRole("button", { name: "添える" })
    expect(attach.getAttribute("aria-expanded")).toBe("false")

    fireEvent.click(attach)
    expect(attach.getAttribute("aria-expanded")).toBe("true")
    fireEvent.click(attach)

    expect(attach.getAttribute("aria-expanded")).toBe("false")
  })

  it("狭い画面の ＋ の面は Esc で何もせず閉じる", () => {
    stubPhoneWidth(true, true)
    renderComposer()

    fireEvent.click(screen.getByRole("button", { name: "添える" }))
    fireEvent.keyDown(screen.getByRole("button", { name: "@ ファイル" }), { key: "Escape" })

    expect(screen.queryByRole("button", { name: "@ ファイル" })).toBeNull()
    expect(textArea().value).toBe("")
  })

  it("狭い画面で添付が上限まで埋まると、＋ の面の「ファイルを添える」は押せず、字が上限の字になり、フォーカスは「/ コマンド」に行く", async () => {
    stubPhoneWidth(true, true)
    renderComposer()
    const fileInput = typedElement(
      document.querySelector('input[type="file"]'),
      HTMLInputElement,
      "画像を選ぶ入力",
    )
    fireEvent.change(fileInput, {
      target: {
        files: [new File(["架空のメモ"], "a.md"), new File(["架空のメモ"], "b.md")],
      },
    })
    await screen.findByText("b.md")

    fireEvent.click(screen.getByRole("button", { name: "添える" }))

    const sheet = screen.getByRole("group", { name: "添える" })
    const attach = within(sheet).getByRole("button", { name: "添付は2件まで（外すと添えられる）" })
    expect(attach.getAttribute("aria-disabled")).toBe("true")
    expect(screen.getByRole("button", { name: "/ コマンド" })).toBe(document.activeElement)

    const pick = vi.spyOn(fileInput, "click")
    fireEvent.click(attach)
    expect(pick).not.toHaveBeenCalled()
    expect(screen.getByRole("group", { name: "添える" })).toBe(sheet)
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

  const confirmations = [
    { name: "Tab", confirm: () => fireEvent.keyDown(textArea(), { key: "Tab" }) },
    { name: "Enter", confirm: () => fireEvent.keyDown(textArea(), { key: "Enter" }) },
    { name: "クリック", confirm: () => fireEvent.mouseDown(screen.getByRole("listitem")) },
  ]

  /** 文の途中の `@src/cli`（すぐ後ろが空白）で候補を出し、`confirm` で確定する。 */
  async function confirmFileMidText(confirm: () => void): Promise<void> {
    fireEvent.change(textArea(), { target: { value: "@src/cli を直して", selectionStart: 8 } })
    await waitFor(() => {
      expect(screen.getAllByRole("listitem")).toHaveLength(1)
    })
    confirm()
  }

  it.each(confirmations)(
    "文の途中で @ の候補を $name で確定すると候補が閉じ、改行でき、次の @ で再び出る",
    async ({ confirm }) => {
      stubFileListFetch()
      renderComposer()

      await confirmFileMidText(confirm)

      expect(textArea().value).toBe("@src/cli.ts を直して")
      expect(screen.queryAllByRole("listitem")).toHaveLength(0)
      expect(fireEvent.keyDown(textArea(), { key: "Enter" })).toBe(true)

      // 送信を挟まない（送信の後始末も候補を開き直すので、打鍵だけで開くかを見る）。
      fireEvent.change(textArea(), { target: { value: "@src/cli.ts を直して @src" } })

      expect(screen.getAllByRole("listitem")).toHaveLength(FIXTURE_FILE_PATHS.length)
    },
  )

  it.each(confirmations)(
    "文の途中で @ の候補を $name で確定した直後に ⌘Enter で送信できる",
    async ({ confirm }) => {
      stubFileListFetch()
      const calls: unknown[] = []
      renderComposer({}, (command) => calls.push(command))

      await confirmFileMidText(confirm)
      fireEvent.keyDown(textArea(), { key: "Enter", metaKey: true })

      expect(calls).toEqual([expect.objectContaining({ text: "@src/cli.ts を直して" })])
    },
  )

  it.each([
    { place: "文頭", value: "/be", caret: 3, confirmed: "/beta " },
    {
      place: "文の途中",
      value: "/alpha /be\n架空の続き",
      caret: 10,
      confirmed: "/alpha /beta \n架空の続き",
    },
  ])("$place の / の候補を確定すると名前が入って候補が閉じる", ({ value, caret, confirmed }) => {
    renderComposer({ slashCommands: ["alpha", "beta"] })

    fireEvent.change(textArea(), { target: { value, selectionStart: caret } })
    fireEvent.keyDown(textArea(), { key: "Tab" })

    expect(textArea().value).toBe(confirmed)
    expect(screen.queryAllByRole("listitem")).toHaveLength(0)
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
      {
        procedure: "session.prompt",
        text: "/clear",
        images: [],
        documents: [],
        routing: "aside-while-working",
      },
    ])
  })

  it("添えられないファイルを選ぶと入力欄のそばに件数と理由が1行出て、字を打つと消える", async () => {
    renderComposer()
    const fileInput = typedElement(
      document.querySelector('input[type="file"]'),
      HTMLInputElement,
      "画像を選ぶ入力",
    )

    fireEvent.change(fileInput, {
      target: { files: [new File([new Uint8Array([0xff, 0xfe, 0x00])], "memo.bin")] },
    })
    const notice = await screen.findByText(
      "1件は添えていません（画像・PDF・UTF-8 のテキストのどれでもない）",
    )
    expect(notice.getAttribute("role")).toBe("status")

    fireEvent.change(textArea(), { target: { value: "架" } })

    expect(screen.queryByText(/添えていません/)).toBeNull()
  })

  it("中身を読み出せないファイル（フォルダ）が混じっても、読めるテキストは札になり、1件を知らせる", async () => {
    renderComposer()
    const fileInput = typedElement(
      document.querySelector('input[type="file"]'),
      HTMLInputElement,
      "画像を選ぶ入力",
    )
    const folder = new File(["x"], "folder")
    vi.spyOn(folder, "arrayBuffer").mockRejectedValue(new DOMException("", "NotFoundError"))

    fireEvent.change(fileInput, {
      target: { files: [folder, new File(["架空のメモ"], "memo.md")] },
    })

    expect(await screen.findByText("memo.md")).toBeDefined()
    expect(screen.getByText("1件は添えていません（壊れていて読めない）")).toBeDefined()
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

    it("File.type が空のテキストを落とすと、文書の札が出る", async () => {
      renderComposer()
      const memo = new File(["架空のメモ"], "memo.md")

      fireEvent.drop(textArea(), { dataTransfer: { types: ["Files"], files: [memo] } })

      expect(await screen.findByText("memo.md")).toBeDefined()
      expect(screen.getByText("1 / 2 件")).toBeDefined()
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

  it("バックグラウンドタスクが残るあいだは「新規」を押せず、理由が title に付く", () => {
    const calls: unknown[] = []
    renderComposer(
      {
        backgroundTasks: [
          { taskId: checkedTaskId("task-1"), kind: "agent", description: "架空の委譲" },
        ],
      },
      (command) => calls.push(command),
    )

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
})
