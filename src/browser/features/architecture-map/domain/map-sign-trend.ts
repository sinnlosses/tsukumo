// 傾向の字。点は新しい順で、増減は色でなく字で読ませる。

import type { MapTrend } from "../../../../shared/architecture-map/architecture-map.ts"

type Points = MapTrend[number]["points"]

/** 古い順に並べた件数。例「16 → 17 → 10 → 9 → 8件」。 */
export function trendLineOf(points: Points): string {
  const counts = points.toReversed().map((point) => String(point.count))
  return `${counts.join(" → ")}件`
}

/** 今の点と1つ前の点の差。点が1つなら空の字。 */
export function trendDiffOf(points: Points): string {
  const [now, before] = points
  if (now === undefined || before === undefined) {
    return ""
  }
  const diff = now.count - before.count
  if (diff === 0) {
    return "7日前と同じ"
  }
  return `7日前より${String(Math.abs(diff))}件${diff < 0 ? "減" : "増"}`
}
