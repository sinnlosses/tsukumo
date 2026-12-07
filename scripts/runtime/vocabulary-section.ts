// 語彙表の綴りごとの検出数と、述語の和語率の週ごとの推移と、セリフの語彙の差し戻しの回数。
// 綴りの分母は綴りを記録した行で、段階（差し戻し・計測）と出どころ（`report`・セリフ）ごとに別の表に数える。
// 和語率の分母は述語の数を記録した受け付けの行。

import { groupBy, sortBy, sumBy, unique } from "remeda"

import { SPEECH_WORDING_REJECTION_REASONS } from "../../src/shared/session/session-event-speech.ts"
import { table } from "./count-table.ts"
import type { SpeechCountRow, SpeechRejectionRow, UsageRecord } from "./report-usage-row.ts"

type AcceptedRow = Pick<UsageRecord, "at" | "predicateCounts" | "measuredWordSpellings">

type SpellingRow = { readonly plainWordSpellings?: readonly string[] }

const REJECTED_SPELLING = "差し戻しの段階の綴り"
const MEASURED_SPELLING = "計測の段階の項目名"

type WeekPredicateCounts = {
  readonly weekStart: string
  readonly wagoVerbCount: number
  readonly sahenCount: number
}

export function vocabularySection(
  records: readonly AcceptedRow[],
  spellingRows: readonly SpellingRow[],
): string {
  return [
    spellingTable(
      spellingRows.flatMap(({ plainWordSpellings }) =>
        plainWordSpellings === undefined ? [] : [plainWordSpellings],
      ),
      REJECTED_SPELLING,
      "差し戻しと counted の",
    ),
    "",
    weeklyWagoRateTable(records),
    "",
    spellingTable(
      records.flatMap(({ measuredWordSpellings }) =>
        measuredWordSpellings === undefined ? [] : [measuredWordSpellings],
      ),
      MEASURED_SPELLING,
      "受け付けの",
    ),
  ].join("\n")
}

/** セリフの語彙の差し戻しの回数を理由別に数えた表と、綴りごとの検出数。理由は0件でも出す。 */
export function speechRejectionSection(rows: readonly SpeechRejectionRow[]): string {
  return [
    table(
      `セリフの語彙の差し戻し × 回数（割合はメインの \`speak\` の語彙の差し戻し${String(rows.length)}回に対する）`,
      SPEECH_WORDING_REJECTION_REASONS,
      rows,
      (row) => [row.reason],
    ),
    "",
    spellingTable(
      rows.flatMap(({ plainWordSpellings }) =>
        plainWordSpellings === undefined ? [] : [plainWordSpellings],
      ),
      REJECTED_SPELLING,
      "セリフの差し戻しの",
    ),
  ].join("\n")
}

/** 通したセリフの計測の段階の項目名ごとの検出数。行は項目名を見つけた `speak` だけが持つ。 */
export function speechCountSection(rows: readonly SpeechCountRow[]): string {
  return spellingTable(
    rows.map((row) => row.measuredWordSpellings),
    MEASURED_SPELLING,
    "セリフの計測の",
  )
}

/** 行の時刻はローカル時刻のオフセット付きで、頭の10字がその日の日付。 */
export function weekStartOf(at: string): string {
  const date = Temporal.PlainDate.from(at.slice(0, 10))
  return date.subtract({ days: date.dayOfWeek - 1 }).toString()
}

/**
 * `spellingsOfRows` は、綴りの欄を記録した行ごとの綴り（欄の無い行は呼ぶ側が除き、分母に入れない）。
 * `subject` は数える綴りの名前、`countedRows` は見出しで行の数の前に置く、数えた行の出どころ（「の」まで）。
 */
function spellingTable(
  spellingsOfRows: readonly (readonly string[])[],
  subject: string,
  countedRows: string,
): string {
  const recorded = spellingsOfRows.map((spellings) => unique(spellings))
  if (recorded.length === 0) {
    return `${subject} × 検出した行の数（${countedRows}行）: 該当なし（綴りを記録した行が無い）`
  }
  const counts = Object.entries(groupBy(recorded.flat(), (spelling) => spelling)).map(
    ([spelling, hits]) => ({ spelling, count: hits.length }),
  )
  return [
    `${subject} × 検出した行の数（綴りを記録した${countedRows}${String(recorded.length)}行のうち。多い順）:`,
    ...sortBy(counts, [({ count }) => count, "desc"], ({ spelling }) => spelling).map(
      ({ spelling, count }) => `  ${spelling.padEnd(26)} ${String(count).padStart(5)}`,
    ),
  ].join("\n")
}

function weeklyWagoRateTable(records: readonly AcceptedRow[]): string {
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
