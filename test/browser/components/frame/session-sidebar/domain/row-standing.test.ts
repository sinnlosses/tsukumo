import { describe, expect, it } from "vitest"

import { rowStandingOf } from "../../../../../../src/browser/components/frame/session-sidebar/domain/row-standing.ts"
import type { SessionOverview } from "../../../../../../src/shared/session/session-overview.ts"
import { shownProgress } from "../../../../../fixture/session-overview.ts"

describe("rowStandingOf", () => {
  it.each<[SessionOverview["status"], string]>([
    ["awaiting-answer", "awaiting-answer"],
    ["failed", "failed"],
    ["done", "done"],
    ["working", "working"],
    ["stopped", "stopped"],
    ["none", "idle"],
  ])("%s の行は %s", (status, standing) => {
    expect(rowStandingOf({ status, progress: shownProgress() })).toBe(standing)
  })

  it("進みの無い会話では、完了だけを目立たせない行にし、答え待ちと失敗は変えない", () => {
    const progress = { kind: "none" } as const

    expect(rowStandingOf({ status: "done", progress })).toBe("done-quiet")
    expect(rowStandingOf({ status: "awaiting-answer", progress })).toBe("awaiting-answer")
    expect(rowStandingOf({ status: "failed", progress })).toBe("failed")
  })
})
