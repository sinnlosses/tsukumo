import { describe, expect, it } from "vitest"

import { interruptionAlertOf, sessionCensusOf } from "../../../src/shared/session/session-census.ts"

describe("interruptionAlertOf", () => {
  it.each([
    {
      statuses: ["working", "awaiting-answer", "working", "done"],
      counts: "作業中 2 件・答え待ち 1 件の",
    },
    { statuses: ["awaiting-answer", "stopped"], counts: "答え待ち 1 件の" },
    { statuses: ["failed", "working"], counts: "作業中 1 件の" },
  ] as const)("$statuses の件数を、0件の種類を省いて言う", ({ statuses, counts }) => {
    expect(interruptionAlertOf(sessionCensusOf(statuses)).startsWith(counts)).toBe(true)
  })

  it("途切れるものが無ければ空", () => {
    expect(interruptionAlertOf(sessionCensusOf(["done", "stopped", "failed", "none"]))).toBe("")
  })
})
