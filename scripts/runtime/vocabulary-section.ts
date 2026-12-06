// 言い換え表の綴りごとの検出数と、述語の和語率の週ごとの推移。
// 綴りの分母は綴りを記録した差し戻しと `counted` の行、和語率の分母は述語の数を記録した受け付けの行。

import { groupBy, sortBy, sumBy, unique } from "remeda"

import type { UsageRecord } from "./report-usage-row.ts"

type PredicateRow = Pick<UsageRecord, "at" | "predicateCounts">

type SpellingRow = { readonly plainWordSpellings?: readonly string[] }

type WeekPredicateCounts = {
  readonly weekStart: string
  readonly wagoVerbCount: number
  readonly sahenCount: number
}

export function vocabularySection(
  records: readonly PredicateRow[],
  spellingRows: readonly SpellingRow[],
): string {
  return [spellingTable(spellingRows), "", weeklyWagoRateTable(records)].join("\n")
}

function spellingTable(rows: readonly SpellingRow[]): string {
  const recorded = rows.flatMap((row) =>
    row.plainWordSpellings === undefined ? [] : [unique(row.plainWordSpellings)],
  )
  if (recorded.length === 0) {
    return "言い換え表の綴り × 検出した行の数: 該当なし（綴りを記録した行が無い）"
  }
  const counts = Object.entries(groupBy(recorded.flat(), (spelling) => spelling)).map(
    ([spelling, hits]) => ({ spelling, count: hits.length }),
  )
  return [
    `言い換え表の綴り × 検出した行の数（綴りを記録した差し戻しと counted の${String(recorded.length)}行のうち。多い順）:`,
    ...sortBy(counts, [({ count }) => count, "desc"], ({ spelling }) => spelling).map(
      ({ spelling, count }) => `  ${spelling.padEnd(26)} ${String(count).padStart(5)}`,
    ),
  ].join("\n")
}

function weeklyWagoRateTable(records: readonly PredicateRow[]): string {
  const recorded = records.flatMap(({ at, predicateCounts }): readonly WeekPredicateCounts[] =>
    predicateCounts === undefined ? [] : [{ weekStart: weekStartOf(at), ...predicateCounts }],
  )
  if (recorded.length === 0) {
    return "述語の和語率 × 週: 該当なし（述語の数を記録した行が無い）"
  }
  const weeks = Object.entries(groupBy(recorded, (row) => row.weekStart))
  return [
    `述語の和語率 × 週（月曜始まりの週。述語の数を記録した${String(recorded.length)}件のうち。率は週の合計の 和語の動詞 ÷（和語の動詞＋サ変））:`,
    ...sortBy(weeks, ([weekStart]) => weekStart).map(([weekStart, rows]) =>
      weekLine(weekStart, rows),
    ),
  ].join("\n")
}

function weekLine(weekStart: string, rows: readonly WeekPredicateCounts[]): string {
  const wago = sumBy(rows, (row) => row.wagoVerbCount)
  const sahen = sumBy(rows, (row) => row.sahenCount)
  const rate = wago + sahen === 0 ? "該当なし" : `${((wago / (wago + sahen)) * 100).toFixed(1)}%`
  return `  ${weekStart} の週 ${String(rows.length).padStart(5)}件  和語の動詞 ${String(wago).padStart(5)}  サ変 ${String(sahen).padStart(5)}  和語率 ${rate.padStart(6)}`
}

/** 行の時刻はローカル時刻のオフセット付きで、頭の10字がその日の日付。 */
function weekStartOf(at: string): string {
  const date = Temporal.PlainDate.from(at.slice(0, 10))
  return date.subtract({ days: date.dayOfWeek - 1 }).toString()
}
