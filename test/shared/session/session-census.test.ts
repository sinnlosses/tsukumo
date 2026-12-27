import { describe, expect, it } from "vitest"

import { interruptionAlertOf, sessionCensusOf } from "../../../src/shared/session/session-census.ts"

describe("interruptionAlertOf", () => {
  it.each([
    {
      statuses: ["working", "awaiting-answer", "working", "done"],
      operation: "止める",
      alert: "作業中 2 件・答え待ち 1 件のセッションがある。止めると、どれも途中で終わる。",
    },
    {
      statuses: ["awaiting-answer", "stopped"],
      operation: "起こし直す",
      alert: "答え待ち 1 件のセッションがある。起こし直すと、どれも途中で終わる。",
    },
    {
      statuses: ["failed", "working"],
      operation: "止める",
      alert: "作業中 1 件のセッションがある。止めると、どれも途中で終わる。",
    },
  ] as const)(
    "$statuses の件数を、0件の種類を省いて言う（$operation）",
    ({ statuses, operation, alert }) => {
      expect(interruptionAlertOf(sessionCensusOf(statuses), operation)).toBe(alert)
    },
  )

  it("途切れるものが無ければ空", () => {
    const census = sessionCensusOf(["done", "stopped", "failed", "none"])
    expect(interruptionAlertOf(census, "止める")).toBe("")
  })
})
