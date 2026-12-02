// 使用量の枠（コンテキスト・5時間・7日・モデルごとの7日）のうち、いちばん逼迫している1つを選ぶ語彙。
// 狭い画面の頭の使用量のカードが、この1つの割合だけを出す。
// 警告の境目はサイドバーの下端の帯の目盛りと同じ（`isContextUsageWarn`・`isPlanWindowWarn`）。

import type { UseContextUsageResult } from "../../../../domain/context-usage.ts"
import { isContextUsageWarn } from "./context-usage-warn.ts"
import { isPlanWindowWarn, modelWindowsOf, type PlanUsageState, windowsOf } from "./plan-window.ts"

/** 割合の読めた枠1つ。`word` は読み上げに使う略さない語。 */
export type UsageReading = {
  readonly word: string
  readonly percentage: number
  readonly warn: boolean
}

/** 割合の読める枠が1つも無いときは `none`。 */
export type TightestUsage = { readonly kind: "none" } | ({ readonly kind: "shown" } & UsageReading)

/**
 * いちばん逼迫している枠。警告の色の枠があればその中から、無ければ全部から、割合の大きいものを選ぶ。
 * 割合が同じなら、コンテキスト・5時間・7日・モデルごとの7日の並びで先のもの。
 */
export function tightestUsageOf(
  context: UseContextUsageResult,
  plan: PlanUsageState,
): TightestUsage {
  const [tightest] = readingsOf(context, plan).toSorted(byTightness)
  return tightest === undefined ? { kind: "none" } : { kind: "shown", ...tightest }
}

/** 逼迫している順に並べる比べ方（`toSorted` は安定なので、同じ割合は元の並びのまま）。 */
function byTightness(left: UsageReading, right: UsageReading): number {
  if (left.warn !== right.warn) {
    return left.warn ? -1 : 1
  }
  return right.percentage - left.percentage
}

function readingsOf(context: UseContextUsageResult, plan: PlanUsageState): readonly UsageReading[] {
  const windows = windowsOf(plan)
  const planWindows = [
    ...(windows === undefined
      ? []
      : [
          { word: "5時間", window: windows.fiveHour },
          { word: "7日", window: windows.sevenDay },
        ]),
    ...modelWindowsOf(plan).map((window) => ({ word: `7日 ${window.name}`, window })),
  ]
  return [
    ...(context.kind === "ready"
      ? [
          {
            word: "コンテキスト",
            percentage: context.percentage,
            warn: isContextUsageWarn(context),
          },
        ]
      : []),
    ...planWindows.flatMap(({ word, window }) =>
      window.utilization === undefined
        ? []
        : [{ word, percentage: window.utilization, warn: isPlanWindowWarn(window) }],
    ),
  ]
}
