import { describe, expect, it } from "vitest"

import { rowStandingOf } from "../../../../../../src/browser/components/frame/session-sidebar/domain/row-standing.ts"
import type { SessionOverview } from "../../../../../../src/shared/session/session-overview.ts"
import { fakeSessionOverview, shownProgress } from "../../../../../fixture/session-overview.ts"

const SETTLED = shownProgress({ origin: { kind: "settled", startedAt: 0, settledAt: 900 } })

describe("rowStandingOf", () => {
  it.each<[SessionOverview["status"], string]>([
    ["awaiting-answer", "awaiting-answer"],
    ["failed", "failed"],
    ["done", "done"],
    ["working", "working"],
    ["stopped", "stopped"],
    ["none", "idle"],
  ])("%s の行は %s", (status, standing) => {
    expect(rowStandingOf(fakeSessionOverview(1, { status, progress: shownProgress() }), {})).toBe(
      standing,
    )
  })

  it("進みの無い会話では、完了だけを目立たせない行にし、答え待ちと失敗は変えない", () => {
    expect(rowStandingOf(fakeSessionOverview(1, { status: "done" }), {})).toBe("done-quiet")
    expect(rowStandingOf(fakeSessionOverview(1, { status: "awaiting-answer" }), {})).toBe(
      "awaiting-answer",
    )
    expect(rowStandingOf(fakeSessionOverview(1, { status: "failed" }), {})).toBe("failed")
  })

  it("見終わった記録のある完了だけを目立たせない行にし、同じ記録があっても失敗は変えない", () => {
    const seen = { 1: 900 }

    expect(rowStandingOf(fakeSessionOverview(1, { status: "done", progress: SETTLED }), seen)).toBe(
      "done-quiet",
    )
    expect(
      rowStandingOf(fakeSessionOverview(1, { status: "failed", progress: SETTLED }), seen),
    ).toBe("failed")
  })
})
