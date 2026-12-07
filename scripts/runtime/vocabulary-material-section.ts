// 語彙の計測の使用記録を、7日ごとの振り返りが読む先頭語の行（列はタブ区切り）に集計する。
// 綴りは取り込みで語彙表の行に引き、表に無い綴りは文字列を持たずに数だけ残す。
// 出力の綴りは常に語彙表の行から取るので、利用者が登録した語の綴りは出力に出ない。

import { entries, groupBy, isDefined, mapValues, sortBy, sumBy, take, unique } from "remeda"

import {
  PLAIN_WORDS,
  type PlainWord,
  type PlainWordStage,
} from "../../src/server/report/core/rules/plain-word.ts"
import type { ReportViolation } from "../../src/server/report/core/rules/report-violation.ts"
import type {
  RejectionRecord,
  SpeechCountRow,
  SpeechRejectionRow,
  UsageRecord,
} from "./report-usage-row.ts"
import { weekStartOf } from "./vocabulary-section.ts"

const LISTED_TOP = 10
const CANDIDATE_MIN_COUNT = 10
const CANDIDATE_TOP = 5

const NO_VALUE = "-"

const PLAIN_WORD_REASON = "plain-word" satisfies ReportViolation["kind"]

const USER_PROPOSAL = "語彙プロファイルへの反映の確認"

type LineHead = "PERIOD" | "MEASURED" | "REJECTED" | "USER" | "WEEK" | "CANDIDATE" | "EMPTY"

type VocabularyMaterialInput = {
  readonly days: number
  readonly startDate: string
  readonly endDate: string
  readonly accepted: readonly Pick<
    UsageRecord,
    "at" | "predicateCounts" | "measuredWordSpellings"
  >[]
  readonly rejected: readonly Pick<RejectionRecord, "at" | "reasons" | "plainWordSpellings">[]
  readonly speechRejected: readonly Pick<SpeechRejectionRow, "plainWordSpellings">[]
  readonly speechCounted: readonly Pick<SpeechCountRow, "measuredWordSpellings">[]
  /** 利用者が登録した語のうち、語彙表に無い語の数。 */
  readonly unlistedUserWordCount: number
}

type StageOutput = {
  readonly head: LineHead
  readonly candidateKind: string
  readonly proposal: string
  readonly spellingsOf: (input: VocabularyMaterialInput) => readonly (readonly string[])[]
}

const STAGE_OUTPUTS = {
  count: {
    head: "MEASURED",
    candidateKind: "measured",
    proposal: "差し戻しの段階への変更の検討",
    spellingsOf: (input) => [
      ...input.accepted.map((row) => row.measuredWordSpellings ?? []),
      ...input.speechCounted.map((row) => row.measuredWordSpellings),
    ],
  },
  reject: {
    head: "REJECTED",
    candidateKind: "rejected",
    proposal: "言い換え先と上流の文面の見直し",
    spellingsOf: (input) => [
      ...input.rejected.map((row) => row.plainWordSpellings ?? []),
      ...input.speechRejected.map((row) => row.plainWordSpellings ?? []),
    ],
  },
} as const satisfies Record<PlainWordStage, StageOutput>

const PLAIN_WORD_BY_SPELLING: ReadonlyMap<string, PlainWord> = new Map(
  PLAIN_WORDS.map((word) => [word.spelling, word]),
)

/** 1行の綴りを語彙表に引いた結果。表に無い綴りは文字列を持たず数だけ。 */
type RowHits = { readonly words: readonly PlainWord[]; readonly unlistedCount: number }

type WordCount = { readonly word: PlainWord; readonly count: number }

type PredicateCounts = { readonly wagoVerbCount: number; readonly sahenCount: number }

export function vocabularyMaterialLines(input: VocabularyMaterialInput): readonly string[] {
  const { accepted, rejected, speechRejected, speechCounted } = input
  if ([accepted, rejected, speechRejected, speechCounted].every((rows) => rows.length === 0)) {
    return [line("EMPTY", "PERIOD")]
  }
  const hitsByStage = mapValues(STAGE_OUTPUTS, (output) => output.spellingsOf(input).map(rowHitsOf))
  const stages = entries(STAGE_OUTPUTS).map(([stage, output]) => ({
    output,
    ranked: rankedWords(stage, hitsByStage[stage]),
  }))
  return [
    line("PERIOD", `${String(input.days)}d`, input.startDate, input.endDate),
    ...stages.flatMap(({ output, ranked }) =>
      ranked.length === 0
        ? [line("EMPTY", output.head)]
        : take(ranked, LISTED_TOP).map(({ word, count }) =>
            line(output.head, word.spelling, String(count)),
          ),
    ),
    line(
      "USER",
      String(input.unlistedUserWordCount),
      String(sumBy(hitsByStage.count, (row) => row.unlistedCount)),
    ),
    ...weekLines(input),
    ...candidateLines(stages, input.unlistedUserWordCount),
  ]
}

function rowHitsOf(spellings: readonly string[]): RowHits {
  const found = unique(spellings).map((spelling) => PLAIN_WORD_BY_SPELLING.get(spelling))
  const words = found.filter(isDefined)
  return { words, unlistedCount: found.length - words.length }
}

/** 今 `stage` の段階にある語だけを、検出した行の数で数える。多い順、同数は綴りの順。 */
function rankedWords(stage: PlainWordStage, rows: readonly RowHits[]): readonly WordCount[] {
  const words = rows.flatMap((row) => row.words.filter((word) => word.stage === stage))
  const counts = Object.values(groupBy(words, (word) => word.spelling)).map((hits) => ({
    word: hits[0],
    count: hits.length,
  }))
  return sortBy(counts, [({ count }) => count, "desc"], ({ word }) => word.spelling)
}

function weekLines(input: VocabularyMaterialInput): readonly string[] {
  const acceptedByWeek = groupBy(input.accepted, (row) => weekStartOf(row.at))
  const rejectedByWeek = groupBy(input.rejected, (row) => weekStartOf(row.at))
  return weekStartsBetween(input.startDate, input.endDate).map((weekStart) => {
    const accepted = acceptedByWeek[weekStart] ?? []
    const rejected = rejectedByWeek[weekStart] ?? []
    return line(
      "WEEK",
      weekStart,
      String(accepted.length + rejected.length),
      ...predicateCells(
        accepted.flatMap(({ predicateCounts }) =>
          predicateCounts === undefined ? [] : [predicateCounts],
        ),
      ),
      String(rejected.filter((row) => row.reasons.includes(PLAIN_WORD_REASON)).length),
    )
  })
}

function weekStartsBetween(startDate: string, endDate: string): readonly string[] {
  const first = Temporal.PlainDate.from(weekStartOf(startDate))
  const last = Temporal.PlainDate.from(weekStartOf(endDate))
  const weekCount = first.until(last).days / 7 + 1
  return Array.from({ length: weekCount }, (_, index) => first.add({ weeks: index }).toString())
}

/** 和語の動詞の数・サ変の数・和語率。述語の数を記録した行が無い週は3つとも値なし。 */
function predicateCells(counts: readonly PredicateCounts[]): readonly string[] {
  if (counts.length === 0) {
    return [NO_VALUE, NO_VALUE, NO_VALUE]
  }
  const wago = sumBy(counts, (row) => row.wagoVerbCount)
  const sahen = sumBy(counts, (row) => row.sahenCount)
  const rate = wago + sahen === 0 ? NO_VALUE : `${((wago / (wago + sahen)) * 100).toFixed(1)}%`
  return [String(wago), String(sahen), rate]
}

function candidateLines(
  stages: readonly { readonly output: StageOutput; readonly ranked: readonly WordCount[] }[],
  unlistedUserWordCount: number,
): readonly string[] {
  const candidates = [
    ...stages.flatMap(({ output, ranked }) =>
      take(
        ranked.filter(({ count }) => count >= CANDIDATE_MIN_COUNT),
        CANDIDATE_TOP,
      ).map(({ word, count }) =>
        line("CANDIDATE", output.candidateKind, word.spelling, String(count), output.proposal),
      ),
    ),
    ...(unlistedUserWordCount === 0
      ? []
      : [line("CANDIDATE", "user", String(unlistedUserWordCount), USER_PROPOSAL)]),
  ]
  return candidates.length === 0 ? [line("EMPTY", "CANDIDATE")] : candidates
}

function line(head: LineHead, ...cells: readonly string[]): string {
  return [head, ...cells].join("\t")
}
