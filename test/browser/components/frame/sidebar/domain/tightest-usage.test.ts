import { describe, expect, it } from "vitest"

import type { PlanUsageState } from "../../../../../../src/browser/components/frame/sidebar/domain/plan-window.ts"
import { tightestUsageOf } from "../../../../../../src/browser/components/frame/sidebar/domain/tightest-usage.ts"
import type { UseContextUsageResult } from "../../../../../../src/browser/domain/context-usage.ts"
import type { PlanUsage } from "../../../../../../src/shared/usage/plan-usage.ts"
import { planUsage } from "../../../../../fixture/plan-usage.ts"

function contextAt(percentage: number): UseContextUsageResult {
  return {
    kind: "ready",
    model: "架空のモデル",
    totalTokens: percentage * 1_000,
    maxTokens: 100_000,
    percentage,
    untilCompactTokens: 0,
    rows: [],
    deferredRows: [],
    mcpTools: [],
    memoryFiles: [],
    skills: [],
    takenAt: 1_800_000_000_000,
  }
}

function planReady(overrides: Partial<PlanUsage> = {}): PlanUsageState {
  return { kind: "ready", usage: planUsage(overrides), takenAt: 1_800_000_000_000 }
}

describe("tightestUsageOf", () => {
  it("警告の境目に届いた枠がなければ、割合のいちばん大きい枠を選ぶ", () => {
    expect(tightestUsageOf(contextAt(40), planReady())).toEqual({
      kind: "shown",
      word: "7日",
      percentage: 61,
      warn: false,
    })
  })

  it("警告の色の枠は、割合がより大きい警告でない枠より先に選ぶ", () => {
    // コンテキストの境目は 70%、プランの枠は 80%。
    const plan = planReady({ sevenDay: { utilization: 78 } })

    expect(tightestUsageOf(contextAt(72), plan)).toEqual({
      kind: "shown",
      word: "コンテキスト",
      percentage: 72,
      warn: true,
    })
  })

  it("モデルごとの7日の枠も比べる", () => {
    const plan = planReady({ modelWindows: [{ name: "Fable", utilization: 90 }] })

    expect(tightestUsageOf(contextAt(40), plan)).toEqual({
      kind: "shown",
      word: "7日 Fable",
      percentage: 90,
      warn: true,
    })
  })

  it("プラン使用量が取れない環境では、コンテキストの割合を出す", () => {
    expect(tightestUsageOf(contextAt(12), { kind: "unavailable" })).toEqual({
      kind: "shown",
      word: "コンテキスト",
      percentage: 12,
      warn: false,
    })
  })

  it("割合の読める枠が1つも無ければ none", () => {
    expect(tightestUsageOf({ kind: "pending" }, { kind: "pending" })).toEqual({ kind: "none" })
    expect(tightestUsageOf({ kind: "unavailable" }, { kind: "unavailable" })).toEqual({
      kind: "none",
    })
  })
})
