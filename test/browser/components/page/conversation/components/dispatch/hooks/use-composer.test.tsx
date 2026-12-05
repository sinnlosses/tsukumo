import { ORPCError } from "@orpc/client"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { ComposerKey } from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/domain/composer-surface.ts"
import { useComposer } from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/hooks/use-composer.ts"
import {
  draftOnSessionChange,
  saveSessionDraft,
} from "../../../../../../../../src/browser/components/page/conversation/domain/composer-draft-storage.ts"
import {
  EMPTY_DRAFT,
  useComposerDraft,
} from "../../../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import { useInquiryDraft } from "../../../../../../../../src/browser/components/page/conversation/stores/inquiry-draft.ts"
import { useArchitectureMapSelection } from "../../../../../../../../src/browser/features/architecture-map/architecture-map-selection.ts"
import { useSession } from "../../../../../../../../src/browser/stores/session.ts"
import { FRAME_ERROR_REASON } from "../../../../../../../../src/shared/frame-error-reason.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../../src/shared/session/session-state.ts"
import { characterInfo, characterPackName } from "../../../../../../../fixture/character.ts"
import { checkedSessionId } from "../../../../../../../fixture/session-id.ts"
import { queryClientWrapper } from "../../../../../../query-client.tsx"
import {
  type CommandSpy,
  putSession,
  putState,
  stateWith,
} from "../../../../../../session-store.ts"

/**
 * `<Composer>` を描かずに、下書き・候補の出し分けと選択位置・キーの読み替え・送り先だけを測る
 * （docs/architecture.md「機能の中を分ける」）。`<textarea>` にどう並ぶかは別のテスト
 * （部品ごと描画する側）が確かめる。フィクスチャはすべて手で書いた架空のもの
 */

afterEach(() => {
  cleanup()
  localStorage.clear()
  // 組み立て中の答えはモジュール単位で残るので、次のテストへ持ち越さない。
  useInquiryDraft.setState(useInquiryDraft.getInitialState(), true)
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
})

const FIXTURE_COMMANDS = {
  slashCommands: ["clear", "compact", "unclear"],
  commandDescriptions: [
    { name: "clear", description: "架空の説明（消す）" },
    { name: "compact", description: "架空の説明（まとめる）" },
    { name: "unclear", description: undefined },
  ],
} satisfies Partial<SessionState>

const BOX = {
  id: "架空の箱",
  title: "架空の表示名",
  summary: "架空の役割",
  level: 2,
  external: false,
  hasChildren: false,
  paths: [],
  problems: [],
} as const

function renderUseComposer(
  stateOverrides: Partial<SessionState> = {},
  spy: CommandSpy = () => {},
): { readonly result: { readonly current: ReturnType<typeof useComposer> } } {
  putSession({ ...INITIAL_SESSION_STATE, ...stateOverrides }, spy)
  const { result } = renderHook(() => useComposer(), { wrapper: queryClientWrapper() })
  return { result }
}

/** 打った文面（キャレットは既定で末尾）。 */
function type(
  result: { readonly current: ReturnType<typeof useComposer> },
  value: string,
  caret = value.length,
): void {
  act(() => {
    result.current.input.onChange({ text: value, caret })
  })
}

type PressedKey = ComposerKey & { readonly prevented: () => boolean }

function key(
  value: string,
  modifiers: {
    readonly ctrl?: boolean
    readonly meta?: boolean
    readonly shift?: boolean
  } = {},
): PressedKey {
  let prevented = false
  return {
    key: value,
    ctrlKey: modifiers.ctrl ?? false,
    metaKey: modifiers.meta ?? false,
    shiftKey: modifiers.shift ?? false,
    keyCode: 0,
    isComposing: false,
    preventDefault: () => {
      prevented = true
    },
    prevented: () => prevented,
  }
}

function press(
  result: { readonly current: ReturnType<typeof useComposer> },
  pressed: PressedKey,
): PressedKey {
  act(() => {
    result.current.input.onKeyDown(pressed)
  })
  return pressed
}

/** `sessionId` に保存してある打ちかけの文面（無ければ空文字）。画面を開いた直後に空の入力欄へ戻る下書きで読む。 */
function savedText(sessionId: string): string {
  return draftOnSessionChange(undefined, checkedSessionId(sessionId), EMPTY_DRAFT)?.text ?? ""
}

describe("useComposer のプレースホルダ", () => {
  it("キャラクターの名前があれば依頼先に入れ、無ければ名前を使わない", () => {
    const named = renderUseComposer({
      character: characterInfo({
        pack: characterPackName("fictional-pack"),
        name: "架空の名前",
        expressions: [],
        editable: false,
      }),
    })
    expect(named.result.current.input.placeholder.startsWith("架空の名前 への依頼を書く")).toBe(
      true,
    )

    const unnamed = renderUseComposer()
    expect(unnamed.result.current.input.placeholder.startsWith("依頼を書く")).toBe(true)
  })
})

describe("useComposer の `/` 補完", () => {
  it("Tab で選んでいる候補を確定し、送らない", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer(FIXTURE_COMMANDS, (command) => calls.push(command))
    type(result, "/cl")
    press(result, key("ArrowDown"))

    expect(press(result, key("Tab")).prevented()).toBe(true)

    expect(result.current.input.draft.text).toBe("/unclear ")
    expect(result.current.suggestion.suggestions.kind).toBe("none")
    expect(calls).toEqual([])
  })

  it("Escape で閉じ、打ち直すとまた開く", () => {
    const { result } = renderUseComposer(FIXTURE_COMMANDS)
    type(result, "/cl")

    press(result, key("Escape"))
    expect(result.current.suggestion.suggestions.kind).toBe("none")

    type(result, "/c")
    expect(result.current.suggestion.suggestions.kind).toBe("command")
  })
})

describe("useComposer の Escape（メインビューの根へ移す）", () => {
  afterEach(() => {
    document.body.replaceChildren()
  })

  /** 入力欄に見立てた欄へフォーカスを置き、その欄を返す。 */
  function focusComposer(): HTMLTextAreaElement {
    const composer = document.createElement("textarea")
    document.body.append(composer)
    composer.focus()
    return composer
  }

  /** MainView が描く根と同じ印の要素を置く。 */
  function putMainViewRoot(): HTMLElement {
    const root = document.createElement("div")
    root.setAttribute("data-main-view", "")
    root.tabIndex = -1
    document.body.append(root)
    return root
  }

  it("補完が開いていなければ、メインビューの根へフォーカスを移して処理済みにする", () => {
    const { result } = renderUseComposer()
    const root = putMainViewRoot()
    focusComposer()
    type(result, "架空の依頼")

    act(() => {
      expect(result.current.input.onKeyDown(key("Escape"))).toBe(true)
    })

    expect(document.activeElement).toBe(root)
  })

  it("補完が開いている間は候補を閉じるだけで移さず、次の Escape で移す", () => {
    const { result } = renderUseComposer(FIXTURE_COMMANDS)
    const root = putMainViewRoot()
    const composer = focusComposer()
    type(result, "/cl")

    press(result, key("Escape"))
    expect(document.activeElement).toBe(composer)

    press(result, key("Escape"))
    expect(document.activeElement).toBe(root)
  })

  it("変換中と修飾キー付きでは移さない", () => {
    const { result } = renderUseComposer()
    putMainViewRoot()
    const composer = focusComposer()

    press(result, { ...key("Escape"), isComposing: true })
    press(result, { ...key("Escape"), keyCode: 229 })
    press(result, key("Escape", { shift: true }))

    expect(document.activeElement).toBe(composer)
  })

  it("メインビューの根が無ければ（雑談モード）処理せず、入力欄に残す", () => {
    const { result } = renderUseComposer()
    const composer = focusComposer()

    act(() => {
      expect(result.current.input.onKeyDown(key("Escape"))).toBe(false)
    })

    expect(document.activeElement).toBe(composer)
  })
})

describe("useComposer の送信", () => {
  it("Command+Enter で前後の空行と末尾の空白を落とし、1行目の字下げは残して送り、下書きを空にする", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    type(result, "\n  架空の依頼  \n\n")

    expect(press(result, key("Enter", { meta: true })).prevented()).toBe(true)

    expect(calls).toEqual([
      {
        procedure: "session.prompt",
        text: "  架空の依頼",
        images: [],
        routing: "aside-when-background",
      },
    ])
    expect(result.current.input.draft.text).toBe("")
  })

  it("Command+Shift+Enter は新しい依頼として送り、フォームの送信は Command+Enter と同じ送り方", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    type(result, "架空の新しい依頼")
    expect(press(result, key("Enter", { meta: true, shift: true })).prevented()).toBe(true)
    type(result, "架空のボタンの依頼")
    act(() => {
      result.current.onSubmit({ preventDefault: () => {} })
    })

    expect(calls).toEqual([
      {
        procedure: "session.prompt",
        text: "架空の新しい依頼",
        images: [],
        routing: "new-request",
      },
      {
        procedure: "session.prompt",
        text: "架空のボタンの依頼",
        images: [],
        routing: "aside-when-background",
      },
    ])
  })

  it.each([
    ["空白", "   "],
    ["ゼロ幅文字", "\u{200B}\u{2060}\n"],
  ])("%sだけの下書きは送らない", (_, text) => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    type(result, text)

    press(result, key("Enter", { meta: true }))

    expect(calls).toEqual([])
  })

  it("ターンの進行中は Command+Enter もフォームの送信も送らない（既定の動作は止める）", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({ turn: { kind: "running", startedAt: 0 } }, (command) =>
      calls.push(command),
    )
    type(result, "架空の依頼")

    expect(press(result, key("Enter", { meta: true })).prevented()).toBe(true)
    let submitPrevented = false
    act(() => {
      result.current.onSubmit({
        preventDefault: () => {
          submitPrevented = true
        },
      })
    })

    expect(submitPrevented).toBe(true)
    expect(calls).toEqual([])
    expect(result.current.input.draft.text).toBe("架空の依頼")
  })

  it.each([
    ["Command+Enter", { meta: true }],
    ["Command+Shift+Enter", { meta: true, shift: true }],
  ])("ターンの進行中に %s を押すと、送れないことを帯で知らせ、下書きを残す", (_, modifiers) => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({ turn: { kind: "running", startedAt: 0 } }, (command) =>
      calls.push(command),
    )
    type(result, "架空の依頼")
    expect(result.current.band.kind).toBe("none")

    press(result, key("Enter", modifiers))

    expect(calls).toEqual([])
    expect(result.current.input.draft.text).toBe("架空の依頼")
    const band = result.current.band
    expect(band.kind).toBe("send-during-turn")
    expect(band.kind === "send-during-turn" && band.text).toContain("中断")
  })

  it("進行中の送れない知らせは、打つと消える", () => {
    const { result } = renderUseComposer({ turn: { kind: "running", startedAt: 0 } })
    type(result, "架空の依頼")
    press(result, key("Enter", { meta: true }))

    type(result, "架空の依頼を直す")

    expect(result.current.band.kind).toBe("none")
  })

  it("進行中の送れない知らせは、ターンが終わると消え、続きのターンが始まっても戻らない", () => {
    const { result } = renderUseComposer({ turn: { kind: "running", startedAt: 0 } })
    type(result, "架空の依頼")
    press(result, key("Enter", { meta: true }))

    act(() => {
      putState(stateWith({ turn: { kind: "idle" }, finishedTurnCount: 1 }))
    })
    expect(result.current.band.kind).toBe("none")

    act(() => {
      putState(stateWith({ turn: { kind: "running", startedAt: 0 }, finishedTurnCount: 1 }))
    })
    expect(result.current.band.kind).toBe("none")
    expect(result.current.input.draft.text).toBe("架空の依頼")
  })

  it("上限の 20,000 字ちょうどの依頼は送る", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    type(result, "あ".repeat(20_000))

    press(result, key("Enter", { meta: true }))

    expect(calls).toMatchObject([{ procedure: "session.prompt", text: "あ".repeat(20_000) }])
    expect(result.current.band.kind).toBe("none")
  })

  it("上限を超える依頼は送らず下書きを残し、超えた字数を帯で知らせる。打ち直すと帯は消える", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    type(result, "あ".repeat(20_001))

    press(result, key("Enter", { meta: true }))

    expect(calls).toEqual([])
    expect(result.current.input.draft.text).toBe("あ".repeat(20_001))
    expect(result.current.band).toEqual({
      kind: "prompt-too-long",
      text: "依頼が長すぎて送っていません。上限は 20,000 字で、1 字超えています",
    })

    type(result, "あ".repeat(25_000))
    expect(result.current.band.kind).toBe("none")

    press(result, key("Enter", { meta: true }))
    expect(result.current.band).toMatchObject({ text: expect.stringContaining("5,000 字超え") })
  })

  it("切断の帯は終了の帯より先に出る", () => {
    const { result } = renderUseComposer({ endedReason: "架空の理由" }, () => {})
    act(() => {
      useSession.getState().setConnection("closed")
    })

    expect(result.current.band.kind).toBe("disconnected")
  })

  it("接続が切れている間は Command+Enter もフォームの送信も送らず、下書きと添付画像を残す", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    type(result, "架空の依頼")
    act(() => {
      useSession.getState().setConnection("closed")
    })

    press(result, key("Enter", { meta: true }))
    act(() => {
      result.current.onSubmit({ preventDefault: () => {} })
    })

    expect(calls).toEqual([])
    expect(result.current.input.draft.text).toBe("架空の依頼")
  })

  it("会話が終わったあとは帯に終了の旨と口を出し、送らず下書きを残す。口は新しいセッションを頼む", () => {
    const calls: { readonly procedure: string }[] = []
    const { result } = renderUseComposer({ endedReason: "架空の理由" }, (command) =>
      calls.push(command),
    )
    type(result, "架空の依頼")

    press(result, key("Enter", { meta: true }))
    act(() => {
      result.current.onSubmit({ preventDefault: () => {} })
    })

    expect(calls).toEqual([])
    expect(result.current.input.draft.text).toBe("架空の依頼")
    const band = result.current.band
    expect(band.kind).toBe("ended")
    expect(band.kind === "ended" && band.text).toContain("架空の理由")

    act(() => {
      if (band.kind === "ended") {
        band.onRestart()
      }
    })

    expect(calls).toEqual([{ procedure: "session.startNewSession" }])
  })

  it("初回の接続中は帯を出さず、切れたあと繋ぎ直している間は出し続け、開いたら消す", () => {
    const { result } = renderUseComposer()
    act(() => {
      useSession.getState().setConnection("connecting")
    })
    expect(result.current.band.kind).toBe("none")

    act(() => {
      useSession.getState().setConnection("closed")
    })
    act(() => {
      useSession.getState().setConnection("connecting")
    })
    expect(result.current.band.kind).toBe("disconnected")

    act(() => {
      useSession.getState().setConnection("open")
    })
    expect(result.current.band.kind).toBe("none")
  })
})

describe("useComposer の届かなかった依頼", () => {
  const THUMBNAIL = "data:image/webp;base64,AAAA"

  afterEach(() => {
    useArchitectureMapSelection.setState({ badge: undefined })
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** happy-dom は画像を読み込まず canvas にも描けないので、控えを作るブラウザの境界だけを代役にする。 */
  function stubImageDecoding(): void {
    vi.stubGlobal(
      "Image",
      class extends EventTarget {
        readonly naturalWidth = 1
        readonly naturalHeight = 1
        set src(_value: string) {
          queueMicrotask(() => this.dispatchEvent(new Event("load")))
        }
      },
    )
    const fake = { imageSmoothingQuality: "low", drawImage: () => {} }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- 控えを作るのに使う2つだけの代役を、構造的に合わない canvas の文脈として差し込むため
    const context = fake as unknown as CanvasRenderingContext2D
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context)
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(THUMBNAIL)
  }

  async function attachImage(result: {
    readonly current: ReturnType<typeof useComposer>
  }): Promise<void> {
    stubImageDecoding()
    const input = document.createElement("input")
    Object.defineProperty(input, "files", {
      value: [new File(["架空の画像"], "fictional.png", { type: "image/png" })],
    })
    act(() => {
      result.current.promptImage.onImagesChosen({ target: input })
    })
    await waitFor(() => {
      expect(result.current.promptImage.images).toHaveLength(1)
    })
  }

  it.each([
    [
      "断られた",
      () =>
        Promise.reject(
          new ORPCError("REFUSED", { data: { reason: FRAME_ERROR_REASON.sessionOccupied } }),
        ),
    ],
    ["接続が切れた", () => Promise.reject(new Error("架空の切断"))],
  ])("%s依頼は、文面・添付画像・箱のバッジを入力欄に戻す", async (_, fail) => {
    const { result } = renderUseComposer({}, (command) =>
      command.procedure === "session.prompt" ? fail() : undefined,
    )
    act(() => {
      useArchitectureMapSelection.getState().attachBadge(BOX)
    })
    await attachImage(result)
    type(result, "架空の依頼")

    press(result, key("Enter", { meta: true }))

    await waitFor(() => {
      expect(result.current.input.draft.text).toBe("架空の依頼")
    })
    expect(result.current.promptImage.images).toEqual([
      { full: expect.stringMatching(/^data:image\/png;base64,/), thumbnail: THUMBNAIL },
    ])
    expect(result.current.mapBox.badge?.id).toBe("架空の箱")
  })

  it("戻すまでに打った字は上書きせず、改行1つを挟んで末尾に足す", async () => {
    const refusal = Promise.withResolvers<never>()
    const { result } = renderUseComposer({}, (command) =>
      command.procedure === "session.prompt" ? refusal.promise : undefined,
    )
    type(result, "架空の依頼")
    press(result, key("Enter", { meta: true }))
    type(result, "あとから打った字")

    refusal.reject(new Error("架空の切断"))

    await waitFor(() => {
      expect(result.current.input.draft).toEqual({
        text: "あとから打った字\n架空の依頼",
        caret: "あとから打った字\n架空の依頼".length,
      })
    })
  })
})

describe("useComposer の打ちかけの保存", () => {
  const identified = (sessionId: string): SessionState =>
    stateWith({ session: { kind: "identified", sessionId: checkedSessionId(sessionId) } })
  const startingState = stateWith({ session: { kind: "starting" } })

  it("A から B へ変わると A の打ちかけを A に保ち、入力欄を B の下書き（無ければ空）にする", () => {
    const { result } = renderUseComposer(identified("a"))
    type(result, "Aの打ちかけ")

    act(() => {
      putState(identified("b"))
    })
    expect(result.current.input.draft.text).toBe("")

    act(() => {
      putState(identified("a"))
    })
    expect(result.current.input.draft.text).toBe("Aの打ちかけ")
  })

  it("新しいセッション（A から未確定を経て B）でも A の打ちかけは B に残らない", () => {
    const { result } = renderUseComposer(identified("a"))
    type(result, "Aの打ちかけ")

    act(() => {
      putState(startingState)
    })
    act(() => {
      putState(identified("b"))
    })
    expect(result.current.input.draft.text).toBe("")

    act(() => {
      putState(identified("a"))
    })
    expect(result.current.input.draft.text).toBe("Aの打ちかけ")
  })

  it("A から未確定に変わると入力欄を空にして A の打ちかけを A に保ち、A に戻ると戻る", () => {
    const { result } = renderUseComposer(identified("a"))
    type(result, "Aの打ちかけ")

    act(() => {
      putState(startingState)
    })
    expect(result.current.input.draft.text).toBe("")
    expect(savedText("a")).toBe("Aの打ちかけ")

    act(() => {
      putState(identified("a"))
    })
    expect(result.current.input.draft.text).toBe("Aの打ちかけ")
  })

  it("未確定のあいだに打った字は A に保たれず、決まった B のものになる", () => {
    const { result } = renderUseComposer(identified("a"))
    type(result, "Aの打ちかけ")
    act(() => {
      putState(startingState)
    })
    type(result, "Bのための字")

    act(() => {
      putState(identified("b"))
    })
    expect(result.current.input.draft.text).toBe("Bのための字")
    expect(savedText("a")).toBe("Aの打ちかけ")
  })

  it("未確定のあいだに送って空のまま B が決まっても、A の保存済みは消えない", () => {
    const { result } = renderUseComposer(identified("a"))
    type(result, "Aの打ちかけ")
    act(() => {
      putState(startingState)
    })
    type(result, "送る字")
    press(result, key("Enter", { meta: true }))
    act(() => {
      putState(identified("b"))
    })

    expect(result.current.input.draft.text).toBe("")
    expect(savedText("a")).toBe("Aの打ちかけ")
  })

  it.each([
    ["入力欄が空なら保存済みを戻す", undefined, { text: "保存済み", caret: 2 }],
    ["入力欄に字があれば触らない", "いま打った字", { text: "いま打った字", caret: 6 }],
  ])("最初にセッションが決まったとき、%s", (_, typed, expected) => {
    saveSessionDraft(checkedSessionId("a"), { text: "保存済み", caret: 2 })
    const { result } = renderUseComposer(startingState)
    if (typed !== undefined) {
      type(result, typed)
    }
    act(() => {
      putState(identified("a"))
    })
    expect(result.current.input.draft).toEqual(expected)
  })
})

describe("useComposer の箱のバッジ", () => {
  afterEach(() => {
    useArchitectureMapSelection.setState({ badge: undefined })
  })

  function attach(result: { readonly current: ReturnType<typeof useComposer> }): void {
    act(() => {
      useArchitectureMapSelection.getState().attachBadge(BOX)
    })
    expect(result.current.mapBox.badge?.id).toBe("架空の箱")
  }

  it("バッジを付けて送ると依頼の頭に1行が入り、送ったあとバッジが外れる", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    attach(result)
    type(result, "架空の依頼")

    press(result, key("Enter", { meta: true }))

    expect(calls).toEqual([
      {
        procedure: "session.prompt",
        text: "{{map: 架空の箱}} 架空の表示名（中の箱）: 架空の役割\n架空の依頼",
        images: [],
        routing: "aside-when-background",
      },
    ])
    expect(result.current.mapBox.badge).toBeUndefined()
  })

  it("slash コマンドの文面ではコマンドを先頭に保つ", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    attach(result)
    type(result, "/next-task 架空の依頼")

    press(result, key("Enter", { meta: true }))

    expect(calls).toMatchObject([
      { text: "/next-task 架空の依頼\n{{map: 架空の箱}} 架空の表示名（中の箱）: 架空の役割" },
    ])
  })

  it("バッジの1行を足すと上限を超える依頼は送らず、バッジも下書きも残す", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    attach(result)
    type(result, "あ".repeat(20_000))

    press(result, key("Enter", { meta: true }))

    expect(calls).toEqual([])
    expect(result.current.mapBox.badge?.id).toBe("架空の箱")
    expect(result.current.input.draft.text).toBe("あ".repeat(20_000))
    expect(result.current.band.kind).toBe("prompt-too-long")
  })

  it("× で外すと1行は入らない", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    attach(result)
    act(() => {
      result.current.mapBox.onRemove()
    })
    type(result, "架空の依頼")

    press(result, key("Enter", { meta: true }))

    expect(calls).toMatchObject([{ text: "架空の依頼" }])
  })
})
