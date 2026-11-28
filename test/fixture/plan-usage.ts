// テストが使う、手で書いた架空のプラン使用量。既定を1つ持ち、呼ぶ側は違うところだけを渡す。

import type { PlanUsage, PlanUsageReport } from "../../src/shared/usage/plan-usage.ts"

/** 架空のプラン使用量1つ。違うところだけを渡す。 */
export function planUsage(overrides: Partial<PlanUsage> = {}): PlanUsage {
  return {
    fiveHour: { utilization: 34, resetsAt: 1_800_010_800_000 },
    sevenDay: { utilization: 61, resetsAt: 1_800_270_000_000 },
    modelWindows: [{ name: "Fable", utilization: 42, resetsAt: 1_800_270_000_000 }],
    ...overrides,
  }
}

/** 契約の種類が無く、claude が「該当しない」を返したときの結果。 */
export function notApplicablePlanUsage(): PlanUsageReport {
  return { kind: "not-applicable" }
}

/** 取れたときの結果（中身は {@link planUsage}）。 */
export function readyPlanUsage(overrides: Partial<PlanUsage> = {}): PlanUsageReport {
  return { kind: "ready", usage: planUsage(overrides) }
}
