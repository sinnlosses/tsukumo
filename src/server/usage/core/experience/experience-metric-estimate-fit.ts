// 結論の行の並びから、見積もりの当たり具合を導く。
// 実際の所要は結論までから答え待ちを引いた時間。委譲あり・なしの群ごとに、新しい順で上限の件数まで見る。

import { median } from "remeda"

import type {
  EstimateFit,
  EstimateFitGroup,
} from "../../../session-driver/core/present-scene-estimate-fit.ts"
import type { ConclusionEntry, ExperienceMetricEntry } from "./experience-metric.ts"

/** 窓の長さ（日）。 */
export const ESTIMATE_FIT_WINDOW_DAYS = 28

/** 群ごとに見る件数の上限。 */
const GROUP_LIMIT = 30

/** 群の件数がこれに満たなければ、その群は導かない。 */
const GROUP_FLOOR = 5

const DAY_MS = 86_400_000
const MINUTE_MS = 60_000

/** 見積もりの当たり具合を導く。`now` はエポックミリ秒。 */
export function estimateFitOf(entries: readonly ExperienceMetricEntry[], now: number): EstimateFit {
  const since = now - ESTIMATE_FIT_WINDOW_DAYS * DAY_MS
  const estimated = entries
    .filter(
      (entry): entry is EstimatedConclusion =>
        entry.kind === "conclusion" &&
        entry.moment === "deliver" &&
        entry.estimate !== undefined &&
        !entry.planStopped &&
        entry.at >= since,
    )
    .toSorted((left, right) => right.at - left.at)
  return {
    delegated: groupFitOf(estimated.filter((entry) => entry.delegated)).at(0),
    solo: groupFitOf(estimated.filter((entry) => !entry.delegated)).at(0),
  }
}

type EstimatedConclusion = ConclusionEntry & {
  readonly estimate: NonNullable<ConclusionEntry["estimate"]>
}

/** 新しい順に並んだ群から、当たり具合を導く（0件か1件の並び）。下限に満たなければ空。 */
function groupFitOf(newestFirst: readonly EstimatedConclusion[]): readonly EstimateFitGroup[] {
  const taken = newestFirst.slice(0, GROUP_LIMIT)
  if (taken.length < GROUP_FLOOR) {
    return []
  }
  const actuals = taken.map((entry) => (entry.untilConclusionMs - entry.askingMs) / MINUTE_MS)
  const ratios = taken.map(
    (entry, index) =>
      (actuals[index] ?? 0) / Math.sqrt(entry.estimate.minMinutes * entry.estimate.maxMinutes),
  )
  return [
    {
      count: taken.length,
      multiplier: Math.max(0.1, Math.round((median(ratios) ?? 0) * 10) / 10),
      inRange: taken.filter((entry, index) => {
        const actual = actuals[index] ?? 0
        return actual >= entry.estimate.minMinutes && actual <= entry.estimate.maxMinutes
      }).length,
    },
  ]
}
