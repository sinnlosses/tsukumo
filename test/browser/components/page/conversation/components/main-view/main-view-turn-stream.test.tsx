import { act, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../../../../src/browser/features/report/markdown.tsx"
import { useSession } from "../../../../../../../src/browser/stores/session.ts"
import type { SessionRecord } from "../../../../../../../src/shared/session/session-record.ts"
import { renderMainView, stepTurn, turnElement } from "../../../../../../fixture/main-view.tsx"
import { detailRecord, requestRecord } from "../../../../../../fixture/session-record.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  window.location.hash = ""
})

function turnsOf(count: number): readonly SessionRecord[] {
  return Array.from({ length: count }, (_unused, turnId) => [
    requestRecord({ text: `架空の依頼${String(turnId)}`, turnId }),
    detailRecord(`架空のレポート${String(turnId)}`),
  ]).flat()
}

/** 同じセッションのまま記録を替える。`hello` で入れると世代が進み、別のセッションになる。 */
function putRecords(records: readonly SessionRecord[]): void {
  act(() => {
    useSession.setState((session) => ({ state: { ...session.state, records } }))
  })
}

function shownTurnIds(): readonly (string | undefined)[] {
  return [...document.querySelectorAll<HTMLElement>("[data-main-view] [data-turn]")].map(
    (element) => element.dataset["turn"],
  )
}

function foldButton(turnId: number): HTMLElement {
  return within(turnElement(turnId)).getByRole("button", {
    name: `全文: 架空の依頼${String(turnId)}`,
  })
}

function toggle(turnId: number): void {
  act(() => {
    fireEvent.click(foldButton(turnId))
  })
}

function hasFullText(turnId: number): boolean {
  return within(turnElement(turnId)).queryByRole("heading", { name: "依頼" }) !== null
}

describe("MainView（やり取りの並び）", () => {
  it("やり取りを古い順に並べ、最新と直前の2件より古い分だけを依頼と結論のカードにする", () => {
    renderMainView(turnsOf(5))

    expect(shownTurnIds()).toEqual(["0", "1", "2", "3", "4"])
    expect([0, 1, 2, 3, 4].map(hasFullText)).toEqual([false, false, true, true, true])
    expect(turnElement(0).textContent).toContain("架空のレポート0")
  })

  it("依頼を続けて送っても前のやり取りは残り、4件目が届くと、画面の外の最古の1件が少し待って畳まれる", () => {
    vi.useFakeTimers()
    // happy-dom は面の高さを持たない。0 のままだと、隠れた面とみなして畳まない。
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400)
    renderMainView(turnsOf(3))

    putRecords(turnsOf(4))
    expect(shownTurnIds()).toEqual(["0", "1", "2", "3"])
    expect(hasFullText(0)).toBe(true)

    act(() => {
      vi.advanceTimersByTime(150)
    })

    expect(hasFullText(0)).toBe(false)
    vi.useRealTimers()
  })

  it("カードを押すと全文が開き、残った行を押すと閉じる。押したボタンはそのままフォーカスを保つ", () => {
    renderMainView(turnsOf(4))
    const button = foldButton(0)
    button.focus()
    expect(button.getAttribute("aria-expanded")).toBe("false")

    toggle(0)

    expect(button.getAttribute("aria-expanded")).toBe("true")
    expect(document.activeElement).toBe(button)
    expect(document.querySelectorAll('[data-turn="0"] [data-report-step]')).toHaveLength(1)

    toggle(0)

    expect(button.getAttribute("aria-expanded")).toBe("false")
    expect(document.querySelectorAll('[data-turn="0"] [data-report-step]')).toHaveLength(0)
  })

  it("開いたやり取りは、依頼が1行に収まれば依頼の投稿を繰り返さず、切れていれば全文を出す", () => {
    renderMainView(turnsOf(4))
    toggle(0)
    expect(hasFullText(0)).toBe(false)
    toggle(0)

    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(100)
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(100)
    toggle(0)

    expect(hasFullText(0)).toBe(true)
  })

  it("手で開いた全文は、ほかのやり取りへ移っても新しいやり取りが届いても開いたまま", () => {
    renderMainView(turnsOf(4))
    toggle(0)

    stepTurn("[")
    putRecords(turnsOf(5))

    expect(foldButton(0).getAttribute("aria-expanded")).toBe("true")
  })

  it("過去のやり取りを選んでも、進み具合のプログレスバーは最新のものを出したまま", () => {
    renderMainView(turnsOf(3), { kind: "running", startedAt: 0 })

    stepTurn("[")

    expect(screen.getAllByRole("button", { name: "手順" })).toHaveLength(1)
  })
})
