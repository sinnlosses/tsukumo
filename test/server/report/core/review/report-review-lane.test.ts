import { describe, expect, it } from "vitest"

import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import type { LaneStanding, WorkPlanClosing } from "../../../../../src/shared/session/work-plan.ts"
import {
  createReportReview,
  FINISHED,
  SESSION_INFO,
  VALID,
} from "../../../../fixture/report-review.ts"

const closing = (workPlanClosing: WorkPlanClosing) => ({ ...VALID, workPlanClosing })

const lanesOf = (...statuses: readonly LaneStanding["status"][]): readonly LaneStanding[] =>
  statuses.map((status, index) => ({ taskId: `T-${String(index)}`, status }))

const reviewWith = (lanes: readonly LaneStanding[]) =>
  createReportReview(() => ({ kind: "planned", remaining: 1, lanes }))

describe("createReportReview の judge（レーン）", () => {
  it("走っているレーンがあるあいだの report は、タスクの ID を添えて差し戻す", () => {
    expect(reviewWith(lanesOf("merged", "running")).judge(closing("finished"))).toEqual({
      kind: "rejected",
      text: expect.stringContaining("レーン T-1"),
      reasons: ["lane-running"],
    })
  })

  it("全レーンが済んだ（最後のレーンはマージ待ち）finished は通る", () => {
    expect(reviewWith(lanesOf("merged", "awaiting-merge")).judge(closing("finished"))).toEqual({
      kind: "accepted",
    })
  })

  it("1つ停止したレーンがあれば finished は差し戻し、同じ場面の stopped は通る", () => {
    const review = reviewWith(lanesOf("merged", "stopped"))

    expect(review.judge(closing("finished"))).toEqual({
      kind: "rejected",
      text: expect.stringContaining("レーン T-1"),
      reasons: ["finished-with-stopped-lane"],
    })
    expect(reviewWith(lanesOf("merged", "stopped")).judge(closing("stopped"))).toEqual({
      kind: "accepted",
    })
  })

  it("補足メッセージのターンでは、走っているレーンがあっても差し戻さない", () => {
    const review = reviewWith(lanesOf("running"))
    const aside: SessionEvent = { kind: "aside", text: "架空の問い", images: [], documents: [] }

    ;[aside, SESSION_INFO].forEach((event) => review.pass(event))
    expect(review.judge(closing("stopped"))).toEqual({ kind: "accepted" })
  })

  it("走っているレーンの枠は1ターンに1回で、次のターンで戻る", () => {
    const review = reviewWith(lanesOf("running"))

    expect(review.judge(closing("stopped")).kind).toBe("rejected")
    expect(review.judge(closing("stopped"))).toEqual({ kind: "accepted" })
    ;[FINISHED, SESSION_INFO].forEach((event) => review.pass(event))
    expect(review.judge({ ...closing("stopped"), conclusion: "架空の別の結論。" })).toMatchObject({
      reasons: ["lane-running"],
    })
  })
})
