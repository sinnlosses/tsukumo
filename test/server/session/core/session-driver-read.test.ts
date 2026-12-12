import { describe, expect, it } from "vitest"

import type { DiagnosticBuffer } from "../../../../src/server/diagnostic/core/diagnostic.ts"
import type { SessionDriver } from "../../../../src/server/session-driver/core/session-driver.ts"
import { createDriverRead } from "../../../../src/server/session/core/session-driver-read.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import type { PlanUsageReport } from "../../../../src/shared/usage/plan-usage.ts"
import { readyPlanUsage } from "../../../fixture/plan-usage.ts"
import { createStubDriver } from "../../../fixture/session-driver.ts"

function readerOver(reports: PlanUsageReport[], clock: { now: number }) {
  const driver: SessionDriver = {
    ...createStubDriver().driver,
    readPlanUsage: () => Promise.resolve(reports.shift() ?? { kind: "unavailable" }),
  }
  const diagnostic: DiagnosticBuffer = { add: () => {}, flush: () => {} }
  return createDriverRead({
    driver: () => Promise.resolve(driver),
    state: () => INITIAL_SESSION_STATE,
    diagnostic,
    now: () => clock.now,
  })
}

describe("createDriverRead の readPlanUsage", () => {
  it("前の代で読めた値を、次の代が一度も読まずに休止しても読めた時刻つきで返す", async () => {
    const clock = { now: 5000 }
    const reader = readerOver(
      [readyPlanUsage(), { kind: "hibernating" }, { kind: "hibernating" }],
      clock,
    )
    await reader.readPlanUsage()
    clock.now = 90_000

    expect(await reader.readPlanUsage()).toEqual({ ...readyPlanUsage(), takenAt: 5000 })
    expect(await reader.readPlanUsage()).toEqual({ ...readyPlanUsage(), takenAt: 5000 })
  })

  it("読めた値が無ければ hibernating のまま返す", async () => {
    const reader = readerOver([{ kind: "hibernating" }], { now: 1 })

    expect(await reader.readPlanUsage()).toEqual({ kind: "hibernating" })
  })
})
