// 節の札 × 節数と、札が許さない塊を使った節の数・許さない組 × 塊の数。分母は行の節。

import { groupBy } from "remeda"

import { REPORT_SHAPE_TAGS } from "../../src/server/report/core/usage/report-usage-record.ts"
import type { UsageRecord } from "./report-usage-row.ts"

type ShapeTagRow = Pick<
  UsageRecord,
  "sectionShapeTags" | "forbiddenShapeSectionCount" | "forbiddenShapeBlocks"
>

export function shapeTagSection(rows: readonly ShapeTagRow[]): string {
  if (rows.length === 0) {
    return "節の札: 記録した行が無い"
  }
  const tags = rows.flatMap((record) => record.sectionShapeTags)
  const taggedCount = tags.filter((tag) => tag !== "unspecified").length
  const forbiddenSections = rows.reduce(
    (total, record) => total + record.forbiddenShapeSectionCount,
    0,
  )
  const pairs = Object.entries(
    groupBy(
      rows.flatMap((record) => record.forbiddenShapeBlocks),
      (use) => `${use.shapeTag} × ${use.blockKind}`,
    ),
  ).map(([pair, uses]) => ({ pair, count: uses.reduce((total, use) => total + use.count, 0) }))
  return [
    `札 × 節数（${String(rows.length)}件の節${String(tags.length)}個のうち。外す基準の対象ではない）:`,
    ...[...REPORT_SHAPE_TAGS, "unspecified"].map((tag) => {
      const count = tags.filter((written) => written === tag).length
      return `  ${tag.padEnd(26)} ${String(count).padStart(5)}  ${percentOf(count, tags.length).padStart(5)}%`
    }),
    "",
    `札が許さない塊を使った節（札を書いた節${String(taggedCount)}個のうち。差し戻しにしない）: ${String(forbiddenSections)}  ${percentOf(forbiddenSections, taggedCount)}%`,
    "札が許さない組 × 塊の数:",
    ...(pairs.length === 0
      ? ["  （無い）"]
      : pairs
          .toSorted((left, right) => right.count - left.count)
          .map(({ pair, count }) => `  ${pair.padEnd(26)} ${String(count).padStart(5)}`)),
  ].join("\n")
}

function percentOf(count: number, total: number): string {
  return (total === 0 ? 0 : (count / total) * 100).toFixed(1)
}
