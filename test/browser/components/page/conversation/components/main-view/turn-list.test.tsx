import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { TurnList } from "../../../../../../../src/browser/components/page/conversation/components/main-view/turn-list.tsx"
import {
  useReadingTurnStore,
  writeReadingTurn,
} from "../../../../../../../src/browser/components/page/conversation/stores/reading-turn.ts"
import { readHashRoute } from "../../../../../../../src/browser/stores/location-hash.ts"
import { useNavDrawer } from "../../../../../../../src/browser/stores/nav-drawer.ts"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import type { SessionRecord } from "../../../../../../../src/shared/session/session-record.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../src/shared/session/session-state.ts"
import { requestEvent } from "../../../../../../fixture/session-event.ts"
import {
  reportRecord,
  requestRecord,
  speechRecord,
} from "../../../../../../fixture/session-record.ts"
import { apply } from "../../../../../../fixture/session-state.ts"
import { putSession } from "../../../../../session-store.ts"

// フィクスチャはすべて手で書いた架空の依頼とレポート（実物の会話は使わない）。

afterEach(() => {
  cleanup()
  useReadingTurnStore.setState(useReadingTurnStore.getInitialState(), true)
  useNavDrawer.setState(useNavDrawer.getInitialState(), true)
  window.location.hash = ""
})

const STARTED_AT = Temporal.Instant.from("2026-01-02T19:10:00Z").epochMilliseconds

/** 済んだやり取り2件（どちらも依頼とレポート）。 */
const TWO_DONE_TURNS: readonly SessionRecord[] = [
  requestRecord({
    turnId: 0,
    text: "架空の1件目の依頼",
    time: { kind: "stamped", at: STARTED_AT },
  }),
  speechRecord({ time: { kind: "stamped", at: STARTED_AT + 6 * 60_000 } }),
  reportRecord("架空の1件目の結論"),
  requestRecord({
    turnId: 1,
    text: "架空の2件目の依頼",
    time: { kind: "stamped", at: STARTED_AT + 20 * 60_000 },
  }),
  speechRecord({ time: { kind: "stamped", at: STARTED_AT + 20 * 60_000 + 23_000 } }),
  reportRecord("架空の2件目の結論"),
]

function renderTurnList(state: Partial<SessionState>): void {
  putSession({ ...INITIAL_SESSION_STATE, ...state })
  render(<TurnList />)
}

function rows(): readonly HTMLElement[] {
  return within(screen.getByRole("list")).getAllByRole("button")
}

describe("TurnList", () => {
  it("やり取りを古い順に並べ、済んだ行は ✓ と「開始の時刻　所要」を出す", () => {
    renderTurnList({ records: TWO_DONE_TURNS })

    expect(rows().map((row) => row.getAttribute("aria-label"))).toEqual([
      "完了: 架空の1件目の依頼",
      "完了: 架空の2件目の依頼",
    ])
    expect(rows().map((row) => row.querySelector(".turn-list-mark")?.textContent)).toEqual([
      "✓",
      "✓",
    ])
    expect(rows().map((row) => row.querySelector(".turn-list-span")?.textContent)).toEqual([
      "19:10　6分",
      "19:30　23秒",
    ])
    expect(rows()[1]?.getAttribute("aria-current")).toBe("true")
    expect(rows().map((row) => row.getAttribute("data-result"))).toEqual(["done", "done"])
  })

  it("印は読んでいるやり取りに付き、位置が移れば移る", () => {
    renderTurnList({ records: TWO_DONE_TURNS })

    act(() => {
      writeReadingTurn(() => ({ turnId: 0, folded: false }))
    })

    expect(rows().map((row) => row.getAttribute("aria-current"))).toEqual(["true", null])
  })

  describe("経過を数えているあいだの最新の行", () => {
    it("2行目は「作業中 <経過>」で、回る輪が付く", () => {
      const startedAt = Temporal.Now.instant().epochMilliseconds - 65_000
      renderTurnList({
        records: [requestRecord({ turnId: 0, text: "架空の作業中の依頼" })],
        turn: { kind: "running", startedAt },
        sdkTurn: {
          kind: "open",
          bodies: { report: true, utterance: true },
          reportDrafting: { kind: "idle" },
        },
      })

      const [row] = rows()
      expect(row?.getAttribute("data-state")).toBe("working")
      expect(row?.querySelector('[role="progressbar"]')).not.toBeNull()
      expect(row?.querySelector(".turn-list-span")?.textContent).toMatch(/^作業中 1:0[5-7]$/u)
    })
  })

  it("行を押すと引き出しを閉じ、そのやり取りに留める", () => {
    renderTurnList({ records: TWO_DONE_TURNS })
    act(() => {
      useNavDrawer.getState().openDrawer()
    })

    fireEvent.click(rows()[0] ?? document.body)

    expect(useNavDrawer.getState().open).toBe(false)
    expect(readHashRoute().turn).toBe(0)
    expect(readHashRoute().screen).toBe("conversation")
  })

  it("ほかの画面で行を押すと、会話の画面へ移る。最新の行なら追従に戻す", () => {
    window.location.hash = "#token-usage"
    renderTurnList({ records: TWO_DONE_TURNS })

    fireEvent.click(rows()[1] ?? document.body)

    expect(readHashRoute().screen).toBe("conversation")
    expect(readHashRoute().turn).toBe("newest")
  })

  it("やり取りが無ければ一言だけ出す", () => {
    renderTurnList({ records: [] })

    expect(screen.getByText("まだやり取りは無い")).toBeDefined()
  })

  describe("並びより前のやり取り", () => {
    const HIDDEN_LINE = /^これより前の \d+ 件は表示していない$/u

    function requests(count: number): SessionEvent[] {
      return Array.from({ length: count }, (_, turn) => requestEvent(`架空の依頼${String(turn)}`))
    }

    it("集計期間から外した依頼があると、一覧の手前にその数の1行が出る", () => {
      renderTurnList(apply(...requests(22)))

      expect(screen.getByRole("list").previousElementSibling?.textContent).toBe(
        "これより前の 2 件は表示していない",
      )
      expect(rows()).toHaveLength(20)
    })

    it("依頼が 20 件までなら出ない", () => {
      renderTurnList(apply(...requests(20)))

      expect(screen.queryByText(HIDDEN_LINE)).toBeNull()
    })

    it("雑談で記録にあって並びに無い依頼も数える", () => {
      renderTurnList(apply({ kind: "chat-mode-changed", chat: true }, ...requests(21)))

      expect(screen.getByText(HIDDEN_LINE).textContent).toBe("これより前の 1 件は表示していない")
      expect(rows()).toHaveLength(20)
    })
  })
})
