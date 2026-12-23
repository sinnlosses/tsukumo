// 節の札 × 節に出た塊の種類の節数と、`list` の style・`mermaid` の図種・駆動 × レポート数。
// 節の数は `sectionShapeTags` と `sectionBlockKinds` の同じ位置を対にして数える。

import { groupBy } from "remeda"

import { REPORT_SHAPE_TAGS } from "../../src/server/report/core/usage/report-usage-record.ts"
import { REPORT_MERMAID_KINDS } from "../../src/shared/report/report-block-diagram.ts"
import { listBlockSchema } from "../../src/shared/report/report-block-prose.ts"
import { table } from "./count-table.ts"
import type { UsageRecord } from "./report-usage-row.ts"

type SectionBlockRow = Pick<
  UsageRecord,
  "sectionShapeTags" | "sectionBlockKinds" | "listStyles" | "mermaidKinds" | "driver"
>

export function sectionBlockSection(rows: readonly SectionBlockRow[]): string {
  if (rows.length === 0) {
    return "札 × 節に出た塊の種類・list の style・mermaid の図種・駆動: 記録した行が無い"
  }
  const sections = rows.flatMap((record) =>
    record.sectionShapeTags.map((shapeTag, index) => ({
      shapeTag,
      blockKinds: record.sectionBlockKinds[index] ?? [],
    })),
  )
  const tagLines = [...REPORT_SHAPE_TAGS, "unspecified"].map((tag) => {
    const own = sections.filter((section) => section.shapeTag === tag)
    const kindCounts = Object.entries(
      groupBy(
        own.flatMap((section) => section.blockKinds),
        (kind) => kind,
      ),
    )
      .map(([kind, uses]) => ({ kind, count: uses.length }))
      .toSorted((left, right) => right.count - left.count)
      .map(({ kind, count }) => `${kind} ${String(count)}`)
    return `  ${tag.padEnd(26)} ${String(own.length).padStart(5)}節  ${kindCounts.join("・")}`
  })
  return [
    `札 × 節に出た塊の種類の節数（${String(rows.length)}件の節${String(sections.length)}個。外す基準の対象ではない）:`,
    ...tagLines,
    "",
    table(
      `\`list\` の style × レポート数（${String(rows.length)}件のうち）`,
      listBlockSchema.shape.style.options,
      rows,
      (record) => record.listStyles,
    ),
    "",
    table(
      `\`mermaid\` の図種 × レポート数（${String(rows.length)}件のうち）`,
      REPORT_MERMAID_KINDS,
      rows,
      (record) => record.mermaidKinds,
    ),
    "",
    table(
      `駆動 × レポート数（${String(rows.length)}件のうち）`,
      ["sdk", "fake"],
      rows,
      (record) => [record.driver],
    ),
  ].join("\n")
}
