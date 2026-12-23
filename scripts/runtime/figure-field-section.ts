// `figure` の種類 × レポート数と、`none` の理由 × レポート数。
// 全レポートと task の最終レポートで1つずつ数える。

import {
  PLACED_FIGURE_KINDS,
  REPORT_FIGURE_NONE_REASONS,
} from "../../src/shared/report/a2ui-report-catalog.ts"
import { table } from "./count-table.ts"
import type { UsageRecord } from "./report-usage-row.ts"

/** `figure` の表に出す種類。0件でも出す。 */
const FIGURE_KINDS: readonly string[] = [...PLACED_FIGURE_KINDS, "none"]

/** `figure` を省いた回・記録前の行・形の崩れ（記録から区別できない）。 */
const UNRECORDED_REASON = "unrecorded"

export function figureFieldSection(rows: readonly UsageRecord[]): string {
  const taskRows = rows.filter((record) => record.forTask)
  const reasons = [...REPORT_FIGURE_NONE_REASONS, UNRECORDED_REASON]
  return [
    table("`figure` の種類 × レポート数（全レポート）", FIGURE_KINDS, rows, figureKindsOf),
    table(
      "`figure` の種類 × レポート数（task の最終レポート）",
      FIGURE_KINDS,
      taskRows,
      figureKindsOf,
    ),
    table("`none` の理由 × レポート数（全レポート）", reasons, rows, noneReasonsOf),
    table("`none` の理由 × レポート数（task の最終レポート）", reasons, taskRows, noneReasonsOf),
  ].join("\n\n")
}

function figureKindsOf(record: UsageRecord): readonly string[] {
  return [record.figureKind]
}

/** `none` の理由。図を置いた行は無い。 */
function noneReasonsOf(record: UsageRecord): readonly string[] {
  return "noneReason" in record ? [record.noneReason] : []
}
