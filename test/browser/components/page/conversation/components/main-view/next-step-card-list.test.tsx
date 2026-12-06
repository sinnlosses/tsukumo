import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { NextStepCards } from "../../../../../../../src/browser/components/page/conversation/components/main-view/next-step-card-list.tsx"
import { useComposerDraft } from "../../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import { buildNextSteps } from "../../../../../../../src/browser/features/report/domain/next-step-plan.ts"
import { useComposerFocus } from "../../../../../../../src/browser/stores/composer-focus.ts"
import type { A2uiReportComponent } from "../../../../../../../src/shared/report/a2ui-report-catalog.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../../src/shared/session/session-state.ts"
import { putSession, putState } from "../../../../../session-store.ts"

// カードの並び・押したときに下書きへ入る文・キーだけを測る。フィクスチャはすべて手で書いた架空のもの。

afterEach(() => {
  cleanup()
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
  useComposerFocus.setState(useComposerFocus.getInitialState(), true)
})

const COMPONENTS: readonly A2uiReportComponent[] = [
  {
    id: "options-1",
    component: "Options",
    title: "架空の比べ",
    items: [
      { name: "架空の案A", verdict: "adopt", reason: "理由" },
      { name: "架空の案B", verdict: "consider", reason: "理由" },
    ],
    fold: "",
    aside: "",
  },
  {
    id: "claims-1",
    component: "Claims",
    items: [
      {
        claim: "架空の主張",
        certainty: "inferred",
        basis: "",
        howToVerify: "架空の手順",
        question: "",
        source: "",
      },
    ],
    fold: "",
    aside: "",
  },
]

/** 再開する・続ける・確かめる・別の案で進める の4件。 */
function renderCards(components: readonly A2uiReportComponent[] = COMPONENTS) {
  putSession(INITIAL_SESSION_STATE)
  const steps = buildNextSteps({
    components,
    sessionRemaining: { kind: "none" },
    outcome: "stopped",
  })
  return render(<NextStepCards steps={steps} />)
}

function section(): HTMLElement {
  return screen.getByRole("region", { name: "次の一手" })
}

/** カードの頭の種類の語。表示中のカードの順。 */
function shownHeads(): string[] {
  return within(section())
    .getAllByRole("listitem")
    .map((item) => item.querySelector(".card-kind")?.textContent ?? "")
}

function pressDigit(key: string, target: Element = document.body): void {
  act(() => {
    fireEvent.keyDown(target, { key })
  })
}

describe("NextStepCards（並び）", () => {
  it("先頭3件をカードにし、先頭にだけ「いちばんのおすすめ」を付け、4件目以降は「ほか n件」で展開する", () => {
    renderCards()

    expect(shownHeads()).toEqual(["再開する", "続ける", "確かめる: 推測 1 件"])
    expect(within(section()).getAllByText("いちばんのおすすめ")).toHaveLength(1)
    const more = screen.getByRole("button", { name: "ほか 1件" })
    expect(more.getAttribute("aria-expanded")).toBe("false")

    fireEvent.click(more)

    expect(shownHeads()).toEqual(["再開する", "続ける", "確かめる: 推測 1 件", "別の案で進める"])
    expect(more.getAttribute("aria-expanded")).toBe("true")
  })

  it("3件以下なら「ほか n件」を出さない", () => {
    renderCards([])

    expect(shownHeads()).toEqual(["再開する"])
    expect(screen.queryByRole("button", { name: /^ほか/u })).toBeNull()
  })

  it("カードの本文は押すと入る文の全文", () => {
    renderCards()

    expect(within(section()).getAllByRole("listitem")[2]?.textContent).toContain(
      "次の点を確かめて。\n1. 架空の主張\n   確かめ方: 架空の手順",
    )
  })

  it("書き手が理由を書いた勧めのカードにだけ一言を出し、理由の無い勧めと派生のカードには出さない", () => {
    renderCards([
      {
        id: "root",
        component: "Report",
        children: ["s1"],
        nextSteps: [
          { name: "架空の直し", draft: "架空の隣も直して。", reason: "架空の同じ原因が残る。" },
          { name: "架空の撮影", draft: "架空の狭い幅でも撮って。" },
        ],
      },
    ])

    const reasons = within(section())
      .getAllByRole("listitem")
      .map((item) => item.querySelector(".card-reason")?.textContent)

    expect(shownHeads()).toEqual(["再開する", "架空の直し", "架空の撮影"])
    expect(reasons).toEqual([undefined, "架空の同じ原因が残る。", undefined])
  })
})

describe("NextStepCards（押したとき）", () => {
  it("押すと下書きに入るだけで、入力欄に字があれば空行を挟んで後ろに足し、案内も「後ろに追加する」になる", () => {
    useComposerDraft.getState().replaceDraft({ text: "打ちかけ", caret: 4 })
    renderCards()

    expect(section().textContent).toContain("押すと入力欄の後ろに追加する（送らない）")
    fireEvent.click(screen.getByRole("button", { name: "再開する を入力欄へ" }))

    expect(useComposerDraft.getState().draft.text).toBe("打ちかけ\n\n止めたところから再開して。")
  })

  it("下書きに文が入っているカードだけに印が付き、もう一度押しても足さず、文を消すと印も消える", () => {
    renderCards()
    expect(section().textContent).toContain("押すと入力欄に入る（送らない）")
    const resume = screen.getByRole("button", { name: "再開する を入力欄へ" })
    const held = (): number => section().querySelectorAll(".card-held").length

    fireEvent.click(resume)
    expect(held()).toBe(1)
    fireEvent.click(resume)
    expect(useComposerDraft.getState().draft.text).toBe("止めたところから再開して。")

    act(() => {
      useComposerDraft.getState().replaceDraft({ text: "", caret: 0 })
    })
    expect(held()).toBe(0)
  })

  it("別の案で進めるは、その後ろに案のカードを開き、選んだ案の文を入れる", () => {
    renderCards()
    fireEvent.click(screen.getByRole("button", { name: "ほか 1件" }))

    const chooser = screen.getByRole("button", { name: "別の案で進めるの案を選ぶ" })
    fireEvent.click(chooser)
    expect(chooser.getAttribute("aria-expanded")).toBe("true")
    expect(useComposerDraft.getState().draft.text).toBe("")
    fireEvent.click(screen.getByRole("button", { name: "架空の案B を入力欄へ" }))

    expect(useComposerDraft.getState().draft.text).toBe("「架空の案B」で進めて。")
  })

  it("切断・終了のあいだはカードを押せず、ボタンの title に理由を持つ", () => {
    renderCards()
    act(() => {
      putState({ ...INITIAL_SESSION_STATE, endedReason: "架空の理由" })
    })
    const resume = screen.getByRole("button", { name: "再開する を入力欄へ" })

    fireEvent.click(resume)
    pressDigit("1")

    expect(resume.getAttribute("aria-disabled")).toBe("true")
    expect(resume.getAttribute("title")).toBe("会話が終了しました")
    expect(useComposerDraft.getState().draft.text).toBe("")
  })
})

describe("NextStepCards（キー）", () => {
  it("数字キーは表示中のカードの位置で押し、展開すると4件目以降にも効く", () => {
    renderCards()

    pressDigit("2")
    expect(useComposerDraft.getState().draft.text).toBe("「架空の案A」で進めて。")
    pressDigit("4")
    expect(screen.queryByRole("button", { name: "架空の案B を入力欄へ" })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "ほか 1件" }))
    pressDigit("4")

    expect(
      screen
        .getByRole("button", { name: "別の案で進めるの案を選ぶ" })
        .getAttribute("aria-expanded"),
    ).toBe("true")
    expect(screen.getByRole("button", { name: "架空の案B を入力欄へ" })).toBeDefined()
  })

  it("書ける要素の上・修飾キー付き・答え待ちのあいだの数字キーは押さない", () => {
    renderCards()
    const textArea = document.createElement("textarea")
    document.body.append(textArea)

    pressDigit("1", textArea)
    act(() => {
      fireEvent.keyDown(document.body, { key: "1", metaKey: true })
    })
    act(() => {
      putState({
        ...INITIAL_SESSION_STATE,
        pending: [{ kind: "permission", id: "ask-1", toolName: "Bash", input: {}, askedAt: 0 }],
      })
    })
    pressDigit("1")
    textArea.remove()

    expect(useComposerDraft.getState().draft.text).toBe("")
  })

  it("← → で隣のカードへ移り、↓ と修飾キーなしの Esc で入力欄へ戻る合図を出す", () => {
    renderCards()
    const buttons = within(section())
      .getAllByRole("listitem")
      .map((item) => item.querySelector("button"))
    const first = buttons[0] ?? document.body
    act(() => {
      first.focus()
    })

    fireEvent.keyDown(first, { key: "ArrowLeft" })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(first, { key: "ArrowRight" })
    expect(document.activeElement).toBe(buttons[1])

    fireEvent.keyDown(first, { key: "ArrowDown" })
    fireEvent.keyDown(first, { key: "Escape" })
    fireEvent.keyDown(first, { key: "Escape", shiftKey: true })

    expect(useComposerFocus.getState().signal).toBe(2)
  })
})
