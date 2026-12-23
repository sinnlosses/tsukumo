// task の最終レポートの報告の種類 × レポート数と、
// 種類ごとに必須の塊（判断の options・調べものの出典・中断の favor）が無い割合。

import { REPORT_GENRES } from "../../src/shared/report/report-task.ts"
import { table } from "./count-table.ts"
import type { UsageRecord } from "./report-usage-row.ts"
import { shareLine } from "./report-usage-section.ts"

type GenreRow = Pick<
  UsageRecord,
  "taskGenre" | "taskOutcome" | "blockKinds" | "hasSourceReference" | "hasFavor"
>

export function genreSection(rows: readonly GenreRow[]): string {
  if (rows.length === 0) {
    return "報告の種類と必須の塊が無い割合: 記録した行が無い"
  }
  const decision = rows.filter((record) => record.taskGenre === "decision")
  const research = rows.filter((record) => record.taskGenre === "research")
  const stopped = rows.filter((record) => record.taskOutcome === "stopped")
  return [
    table(
      `報告の種類 × レポート数（task の最終レポート${String(rows.length)}件のうち）`,
      [...REPORT_GENRES, "unspecified"],
      rows,
      (record) => [record.taskGenre],
    ),
    [
      "種類ごとに必須の塊が無い割合（外す基準の対象ではない。差し戻しにしない）:",
      shareLine(
        "判断",
        "options 無し",
        decision,
        (record) => !record.blockKinds.includes("options"),
      ),
      shareLine(
        "調べもの",
        "出典も path:line も無し",
        research,
        (record) => !record.hasSourceReference,
      ),
      shareLine("中断", "favor 無し", stopped, (record) => !record.hasFavor),
    ].join("\n"),
  ].join("\n\n")
}
