import { fireEvent, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { StampedPendingAsk } from "../../../../../../../src/shared/session-driver/pending-ask.ts"
import { renderComposer, resetComposerTest, textArea } from "../../../../../composer-harness.tsx"

afterEach(() => {
  resetComposerTest()
})

/** 幅（760px 以下か）と主な入力（触るか）を別々に答える `matchMedia` に差し替える。 */
function stubScreen(device: { readonly narrow: boolean; readonly coarse: boolean }): void {
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    matches:
      (!query.includes("max-width: 760px") || device.narrow) &&
      (!query.includes("pointer: coarse") || device.coarse) &&
      (query.includes("max-width: 760px") || query.includes("pointer: coarse")),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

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

function sendFromFocusedInput(): void {
  renderComposer()
  textArea().focus()
  fireEvent.change(textArea(), { target: { value: "架空の依頼" } })
  fireEvent.keyDown(textArea(), { key: "Enter", metaKey: true })
  expect(textArea().value).toBe("")
}

describe("Composer（送ったあとのフォーカス）", () => {
  it("狭い画面で送ると入力欄からフォーカスが外れる", () => {
    stubScreen({ narrow: true, coarse: true })
    sendFromFocusedInput()
    expect(document.activeElement).not.toBe(textArea())
  })

  it("狭い画面でも主な入力が細かいときは、送ると入力欄にフォーカスが残る", () => {
    stubScreen({ narrow: true, coarse: false })
    sendFromFocusedInput()
    expect(document.activeElement).toBe(textArea())
  })

  it("狭い画面で質問に字で答えても入力欄からフォーカスが外れる", () => {
    stubScreen({ narrow: true, coarse: true })
    renderComposer({ pending: [QUESTION_PENDING], turn: { kind: "running", startedAt: 0 } })
    const answerArea = screen.getByPlaceholderText("答えを書くか、上で選ぶ")
    answerArea.focus()
    fireEvent.change(answerArea, { target: { value: "架空の自由な答え" } })
    fireEvent.keyDown(answerArea, { key: "Enter", metaKey: true })
    expect(document.activeElement).not.toBe(answerArea)
  })

  it("広い画面で送ると入力欄にフォーカスが残る", () => {
    stubScreen({ narrow: false, coarse: true })
    sendFromFocusedInput()
    expect(document.activeElement).toBe(textArea())
  })
})
