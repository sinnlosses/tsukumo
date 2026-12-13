import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { Turn } from "../../../../../../../src/browser/components/page/conversation/components/main-view/turn.tsx"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../../src/shared/session/session-state.ts"
import {
  laneOf,
  laneReturnedEvent,
  laneStartedEvent,
  MAIN_PARALLEL_PLAN_EVENT,
} from "../../../../../../fixture/lane.ts"
import { SETTLED } from "../../../../../../fixture/main-view-entry.ts"
import { ask, turnOf } from "../../../../../../fixture/main-view-report.ts"
import { stubPhoneWidth } from "../../../../../phone-width.ts"
import { putSession } from "../../../../../session-store.ts"

const plan = (current: number, phaseSummary: string): SessionEvent => ({
  kind: "work-plan",
  delegatedRange: { kind: "none" },
  skippedPhases: [],
  awaitingSummary: { kind: "none" },
  phaseIds: [],
  phases: ["架空のフェーズA", "架空のフェーズB"],
  current,
  finishedInGroup: [],
  phaseSummary,
})

function summariesOf(events: readonly SessionEvent[]): readonly string[] {
  putSession(INITIAL_SESSION_STATE)
  stubPhoneWidth(false)
  const turn = turnOf(events, SETTLED, false)
  if (turn === undefined) {
    throw new Error("やり取りが無い")
  }
  const { container } = render(<Turn turn={turn} newest freshReport={false} />)
  return [...container.querySelectorAll("summary")].map((summary) => summary.textContent ?? "")
}

describe("Turn（レーンの中間レポートの見出し）", () => {
  it("2本のレーンの中間レポートは、見出しの頭にそれぞれのタスク ID が出る", () => {
    const a = laneOf("T-a", "wf-a")
    const b = laneOf("T-b", "wf-b")

    const summaries = summariesOf([
      ask,
      MAIN_PARALLEL_PLAN_EVENT,
      laneStartedEvent(a),
      laneStartedEvent(b),
      laneReturnedEvent(a, "impl-1", "架空のまとめA。"),
      laneReturnedEvent(b, "impl-1", "架空のまとめB。"),
    ])

    expect(summaries.filter((text) => text.includes("T-a"))).toHaveLength(1)
    expect(summaries.filter((text) => text.includes("T-b"))).toHaveLength(1)
  })

  it("レーンの無い中間レポートの見出しは、タスク ID を持たない今の字のまま", () => {
    const summaries = summariesOf([ask, plan(0, ""), plan(1, "架空のまとめ。")])

    expect(summaries.some((text) => text.includes("1/2 架空のフェーズA"))).toBe(true)
    expect(summaries.some((text) => text.includes("·"))).toBe(false)
  })
})
