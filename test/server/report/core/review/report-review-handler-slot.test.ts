import { describe, expect, it } from "vitest"

import type { ReportReview } from "../../../../../src/server/report/core/review/report-review-type.ts"
import type { ReportDraft } from "../../../../../src/server/report/core/rules/draft.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { reportDraft, reportEvent } from "../../../../fixture/report-event.ts"
import {
  createReportReview,
  FINISHED,
  INVALID,
  noPlan,
  sectionsOf,
  VALID,
} from "../../../../fixture/report-review.ts"
import { checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

const OTHER: ReportDraft = reportDraft({
  conclusion: "別の架空の結論。",
  sections: sectionsOf("架空の根拠。"),
})

const NOTED_REASONS = [
  "missing-session-remaining",
  "missing-waiting-line",
  "memo-without-owner",
  "a2ui-unreferenced-dropped",
]

const finished = (toolUseId: string, isError: boolean): SessionEvent => ({
  kind: "tool-finished",
  toolUseId: checkedToolUseId(toolUseId),
  content: isError ? "架空の失敗" : "ok",
  isError,
})

const malformed = (toolUseId: string): SessionEvent => ({
  kind: "report-malformed",
  toolUseId: checkedToolUseId(toolUseId),
  argumentChars: { total: 0, fields: {} },
})

/** handler の引数の `report` を呼び出しのイベントにして流し、結果まで通したときの出力。 */
const settle = (
  review: ReportReview,
  toolUseId: string,
  draft: ReportDraft,
): readonly SessionEvent[] => {
  review.pass(
    reportEvent({
      toolUseId,
      conclusion: draft.conclusion,
      components: draft.components,
      favor: draft.favor,
      checks: draft.checks,
      workPlanClosing: draft.workPlanClosing,
    }),
  )
  return review.pass(finished(toolUseId, false))
}

const noteAll = (review: ReportReview): void => {
  review.noteDroppedParts(["fictional-part"])
  review.noteFilledFields(["sessionRemaining", "waitingLine"])
  review.noteRepairedStructure(["memo-without-owner"], (components) => components)
}

const countedReasonsOf = (events: readonly SessionEvent[]): readonly string[] =>
  events.flatMap((event) => (event.kind === "report-counted" ? event.reasons : []))

describe("createReportReview の handler から tool-finished への札", () => {
  it("補った欄・直した構造・捨てた部品の札は同じ呼び出しで使い切り、次の呼び出しの記録に出ない", () => {
    const review = createReportReview(noPlan)

    expect(review.judge(VALID)).toEqual({ kind: "accepted" })
    noteAll(review)
    const first = countedReasonsOf(settle(review, "toolu_r1", VALID))
    review.raiseNews()
    expect(review.judge(OTHER)).toEqual({ kind: "accepted" })
    const second = countedReasonsOf(settle(review, "toolu_r2", OTHER))

    expect(first).toEqual(expect.arrayContaining(NOTED_REASONS))
    expect(second.filter((reason) => NOTED_REASONS.includes(reason))).toEqual([])
  })

  it("癖: 引数が読めなかった呼び出しは補った欄・直した構造・捨てた部品の札を使い切らず、次の呼び出しの記録へ漏れる", () => {
    const review = createReportReview(noPlan)

    noteAll(review)
    review.pass(malformed("toolu_m1"))
    const failed = review.pass(finished("toolu_m1", true))
    expect(review.judge(VALID)).toEqual({ kind: "accepted" })
    const next = countedReasonsOf(settle(review, "toolu_r1", VALID))

    expect(failed.map((event) => event.kind)).toEqual(["tool-finished", "report-rejected"])
    expect(next).toEqual(expect.arrayContaining(NOTED_REASONS))
  })

  it("上限で通した札は、引数が読めなかった呼び出しでは出ずに捨てられる", () => {
    const review = createReportReview(noPlan)

    expect(review.judge(INVALID).kind).toBe("rejected")
    expect(review.judge(INVALID)).toEqual({ kind: "accepted" })
    review.pass(malformed("toolu_m1"))
    const failed = review.pass(finished("toolu_m1", true))
    const next = settle(review, "toolu_r1", VALID)

    expect(failed.map((event) => event.kind)).toEqual(["tool-finished", "report-rejected"])
    expect(failed.at(-1)).toMatchObject({ reasons: ["tool-error"] })
    expect(next.filter((event) => event.kind === "gate-refused")).toEqual([])
  })

  it("結果の届かない report-malformed はターンの終わりに出ずに捨てられ、預かった report は出る", () => {
    const review = createReportReview(noPlan)
    const held = reportEvent({ toolUseId: "toolu_r1" })

    review.pass(held)
    review.pass(malformed("toolu_m1"))
    const ended = review.pass(FINISHED)
    const late = review.pass(finished("toolu_m1", true))

    expect(ended).toEqual([held, FINISHED])
    expect(late.map((event) => event.kind)).toEqual(["tool-finished"])
  })
})
