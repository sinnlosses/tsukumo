// 報告のパターン × レポート数と、報告のパターン × 報告の種類。分母は `pattern` を記録した行。

import { groupBy, unique } from "remeda"

import { REPORT_PATTERNS } from "../../src/server/report/core/usage/report-pattern.ts"
import { table } from "./count-table.ts"
import type { UsageRecord } from "./report-usage-row.ts"

type PatternRow = Pick<UsageRecord, "pattern" | "taskGenre">

type RecordedPatternRow = { readonly pattern: string; readonly taskGenre: string }

export function patternSection(rows: readonly PatternRow[]): string {
  const recorded = rows.flatMap(({ pattern, taskGenre }): readonly RecordedPatternRow[] =>
    pattern === undefined ? [] : [{ pattern, taskGenre }],
  )
  if (recorded.length === 0) {
    return "報告のパターン: 記録した行が無い"
  }
  const patterns = unique([...REPORT_PATTERNS, ...recorded.map((row) => row.pattern)])
  return [
    table(
      `報告のパターン × レポート数（パターンを記録した${String(recorded.length)}件のうち）`,
      REPORT_PATTERNS,
      recorded,
      (row) => [row.pattern],
    ),
    "",
    `報告のパターン × 報告の種類（パターンを記録した${String(recorded.length)}件。task の無いレポートの種類は none）:`,
    ...patterns.map((pattern) =>
      genreLine(
        pattern,
        recorded.filter((row) => row.pattern === pattern),
      ),
    ),
  ].join("\n")
}

function genreLine(pattern: string, own: readonly RecordedPatternRow[]): string {
  const genreCounts = Object.entries(groupBy(own, (row) => row.taskGenre))
    .map(([genre, uses]) => ({ genre, count: uses.length }))
    .toSorted((left, right) => right.count - left.count)
    .map(({ genre, count }) => `${genre} ${String(count)}`)
  return `  ${pattern.padEnd(26)} ${String(own.length).padStart(5)}件  ${genreCounts.join("・")}`
}
