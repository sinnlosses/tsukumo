import { act } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import type { useComposer } from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/hooks/use-composer.ts"
import { useArchitectureMapSelection } from "../../../../../../../../src/browser/features/architecture-map/architecture-map-selection.ts"
import { useSession } from "../../../../../../../../src/browser/stores/session.ts"
import type { SessionState } from "../../../../../../../../src/shared/session/session-state.ts"
import { characterInfo, characterPackName } from "../../../../../../../fixture/character.ts"
import { question, questionPending } from "../../../../../../../fixture/inquiry-pending.ts"
import { putState, stateWith } from "../../../../../../session-store.ts"
import {
  BOX,
  key,
  press,
  registerComposerCleanup,
  renderUseComposer,
  type,
} from "./use-composer-fixture.ts"

/**
 * `<Composer>` を描かずに、下書き・候補の出し分けと選択位置・キーの読み替え・送り先だけを測る
 * （docs/architecture.md「機能の中を分ける」）。`<textarea>` にどう並ぶかは別のテスト
 * （部品ごと描画する側）が確かめる。フィクスチャはすべて手で書いた架空のもの
 */

registerComposerCleanup()

const RUNNING = { kind: "running", startedAt: 0 } as const satisfies SessionState["turn"]

const FIXTURE_COMMANDS = {
  slashCommands: ["clear", "compact", "unclear"],
  commandDescriptions: [
    { name: "clear", description: "架空の説明（消す）" },
    { name: "compact", description: "架空の説明（まとめる）" },
    { name: "unclear", description: undefined },
  ],
} satisfies Partial<SessionState>

/** 文字列を持つ架空のクリップボード。 */
function textClipboard(text: string): DataTransfer {
  const clipboard = new DataTransfer()
  clipboard.setData("text/plain", text)
  return clipboard
}

/** 入力欄への貼り付け（文字は入力欄のサーフェスが入れるので、下書きは別に打つ）。 */
function paste(
  result: { readonly current: ReturnType<typeof useComposer> },
  clipboardData: DataTransfer,
): void {
  act(() => {
    result.current.promptAttachment.onPaste({ clipboardData, preventDefault: () => {} })
  })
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
    expect(named.result.current.input.placeholder.startsWith("架空の名前への依頼を書く")).toBe(true)

    const unnamed = renderUseComposer()
    expect(unnamed.result.current.input.placeholder.startsWith("依頼を書く")).toBe(true)
  })

  it("名前の方向の制御文字は印に替え、「への依頼を書く」を論理の順のまま残す", () => {
    const named = renderUseComposer({
      character: characterInfo({
        pack: characterPackName("fictional-pack"),
        name: "Bot‮abc",
        expressions: [],
        editable: false,
      }),
    })
    expect(named.result.current.input.placeholder.startsWith("Bot⟦U+202E⟧abcへの依頼を書く")).toBe(
      true,
    )
  })

  it("仕事のターンの進行中だけ、作業を止めずに届くと案内する", () => {
    const working = renderUseComposer({ turn: RUNNING })
    expect(working.result.current.input.placeholder).toBe("メッセージを書く（作業は止めずに届く）")

    const chatting = renderUseComposer({ turn: RUNNING, chatMode: true })
    expect(chatting.result.current.input.placeholder).toBe("話しかける")
    expect(chatting.result.current.input.label).toBe("話しかける")

    const answering = renderUseComposer({
      turn: RUNNING,
      pending: [questionPending([question()])],
    })
    expect(answering.result.current.input.placeholder).not.toContain("作業は止めずに届く")
  })
})

describe("useComposer の雑談の置き文字", () => {
  it("雑談では名前に話しかける形にし、入力欄の名前も替える。仕事と質問への答え待ちは変えない", () => {
    const character = characterInfo({
      pack: characterPackName("fictional-pack"),
      name: "架空の名前",
      expressions: [],
      editable: false,
    })
    const named = renderUseComposer({ character, chatMode: true })
    expect(named.result.current.input.placeholder.startsWith("架空の名前に話しかける")).toBe(true)

    const answering = renderUseComposer({
      chatMode: true,
      turn: RUNNING,
      pending: [questionPending([question()])],
    })
    expect(answering.result.current.input.label).toBe("質問への答えを書く")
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

  it("文頭がコマンドなら2語目でも開き、確定はその語だけを置き換える", () => {
    const { result } = renderUseComposer(FIXTURE_COMMANDS)
    type(result, "/loop /com 架空の続き", "/loop /com".length)

    press(result, key("Enter"))

    expect(result.current.input.draft).toEqual({
      text: "/loop /compact  架空の続き",
      caret: "/loop /compact ".length,
    })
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
        documents: [],
        routing: "aside-while-working",
      },
    ])
    expect(result.current.input.draft.text).toBe("")
  })

  it("改行を含む文を貼って送ると、貼った文が `pastes` に載る", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    paste(result, textClipboard("架空の1行目\r\n架空の2行目"))
    type(result, "架空の前置き\n架空の1行目\n架空の2行目")

    press(result, key("Enter", { meta: true }))

    expect(calls).toMatchObject([
      { procedure: "session.prompt", pastes: ["架空の1行目\n架空の2行目"] },
    ])
  })

  it("ファイルの貼り付けと、打つ文から消した貼り付けでは `pastes` の欄を載せない", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({}, (command) => calls.push(command))
    const files = textClipboard("架空のファイル名\n架空の2行目")
    files.items.add(new File(["架空"], "fictional.bin"))
    paste(result, files)
    paste(result, textClipboard("架空の消した1行目\n架空の消した2行目"))
    type(result, "架空のファイル名\n架空の2行目")

    press(result, key("Enter", { meta: true }))

    expect(calls).toHaveLength(1)
    expect(calls[0]).not.toHaveProperty("pastes")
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
        documents: [],
        routing: "new-request",
      },
      {
        procedure: "session.prompt",
        text: "架空のボタンの依頼",
        images: [],
        documents: [],
        routing: "aside-while-working",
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

  it.each([
    ["待ち", []],
    [
      "許可の答え待ち",
      [{ kind: "permission", id: "ask-1", toolName: "Bash", input: {}, askedAt: 0 }],
    ],
  ] as const)(
    "仕事のターンの進行中（%s）の Command+Enter は補足メッセージの送り方で送り、下書きを空にする",
    (_, pending) => {
      const calls: unknown[] = []
      const { result } = renderUseComposer({ turn: RUNNING, pending }, (command) =>
        calls.push(command),
      )
      type(result, "架空の補足")

      expect(press(result, key("Enter", { meta: true })).prevented()).toBe(true)

      expect(calls).toEqual([
        {
          procedure: "session.prompt",
          text: "架空の補足",
          images: [],
          documents: [],
          routing: "aside-while-working",
        },
      ])
      expect(result.current.input.draft.text).toBe("")
      expect(result.current.band.kind).not.toBe("send-during-turn")
    },
  )

  it("仕事のターンの進行中のフォームの送信は、補足メッセージの送り方で送る", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({ turn: RUNNING }, (command) => calls.push(command))
    type(result, "架空の補足")

    act(() => {
      result.current.onSubmit({ preventDefault: () => {} })
    })

    expect(calls).toEqual([
      {
        procedure: "session.prompt",
        text: "架空の補足",
        images: [],
        documents: [],
        routing: "aside-while-working",
      },
    ])
    expect(result.current.input.draft.text).toBe("")
  })

  it("雑談のターンの進行中はフォームの送信を送らない（既定の動作は止める）", () => {
    const calls: unknown[] = []
    const { result } = renderUseComposer({ turn: RUNNING, chatMode: true }, (command) =>
      calls.push(command),
    )
    type(result, "架空の依頼")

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
    [
      "仕事で Command+Shift+Enter",
      false,
      { meta: true, shift: true },
      "進行中は新しい依頼を送れません（⌘⏎ なら作業を止めずに届きます）",
    ],
    [
      "雑談で Command+Enter",
      true,
      { meta: true },
      "進行中は送れません（中断してから送ってください）",
    ],
    [
      "雑談で Command+Shift+Enter",
      true,
      { meta: true, shift: true },
      "進行中は送れません（中断してから送ってください）",
    ],
  ])(
    "ターンの進行中に%sを押すと、送らずに理由の帯を出し、下書きを残す",
    (_, chatMode, modifiers, text) => {
      const calls: unknown[] = []
      const { result } = renderUseComposer({ turn: RUNNING, chatMode }, (command) =>
        calls.push(command),
      )
      type(result, "架空の依頼")
      expect(result.current.band.kind).toBe("none")

      press(result, key("Enter", modifiers))

      expect(calls).toEqual([])
      expect(result.current.input.draft.text).toBe("架空の依頼")
      expect(result.current.band).toEqual({ kind: "send-during-turn", text })
    },
  )

  it("進行中の送れない知らせは、打つと消える", () => {
    const { result } = renderUseComposer({ turn: RUNNING })
    type(result, "架空の依頼")
    press(result, key("Enter", { meta: true, shift: true }))

    type(result, "架空の依頼を直す")

    expect(result.current.band.kind).toBe("none")
  })

  it("進行中の送れない知らせは、ターンが終わると消え、続きのターンが始まっても戻らない", () => {
    const { result } = renderUseComposer({ turn: RUNNING })
    type(result, "架空の依頼")
    press(result, key("Enter", { meta: true, shift: true }))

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
        documents: [],
        routing: "aside-while-working",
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
