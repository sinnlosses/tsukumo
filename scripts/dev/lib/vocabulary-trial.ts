// 語彙の試行の、条件ごとの system の組み立てと、書き手の応答の計測・集計。
// 保存するのは書き手の応答（TrialRun）だけで、数値と対比はそこから毎回導出する。IO は入口が持つ。

import { countBy, groupBy, identity, sortBy, sumBy, unique } from "remeda"
import { z } from "zod"

import {
  measuredWordSpellingsIn,
  measuredWordSpellingsInSpeech,
  plainWordSpellingsIn,
  plainWordSpellingsInSpeech,
  proseSegmentsOf,
  reportProseSegmentsOf,
} from "../../../src/server/report/core/rules/prose/plain-word-find.ts"
import {
  predicateCountsInSpeech,
  predicateCountsOf,
} from "../../../src/server/report/core/usage/predicate-count.ts"
import { reportEvents } from "../../../src/server/session-driver/core/message/sdk-report-message.ts"
import { judgeSpeechWording } from "../../../src/server/session-driver/core/speech-review.ts"
import { takeSystemPromptAppend } from "../../../src/server/system-prompt/core/system-prompt.ts"
import { VOCABULARY_RULE_PROMPT } from "../../../src/server/system-prompt/core/vocabulary-rule.ts"
import { EXPRESSIONS } from "../../../src/shared/character-pack/expression.ts"
import { MAX_FIRST_SENTENCE, MAX_HEADING } from "../../../src/shared/report/report-limit.ts"
import { reportOutline } from "../../../src/shared/report/report-outline.ts"
import { staticReportComponents } from "../../../src/shared/report/report-static-component-list.ts"
import { isToolUseId, type ToolUseId } from "../../../src/shared/session/tool-use-id.ts"
import { extractComponents } from "./a2ui-output-judge.ts"
import { judgeReport, type ReportJudgement, reportSystemPrompt } from "./html-comparison-write.ts"

export const TRIAL_TARGETS = ["report", "speech"] as const
const TRIAL_MATERIALS = ["wago", "neutral"] as const
const TRIAL_CONDITION_IDS = ["none", "production", "custom"] as const

export type TrialTarget = (typeof TRIAL_TARGETS)[number]
export type TrialMaterial = (typeof TRIAL_MATERIALS)[number]

/** 語彙の規則の条件。custom は --rule のファイルの全文を持つ。 */
export type TrialCondition =
  | { readonly id: "none" }
  | { readonly id: "production" }
  | { readonly id: "custom"; readonly rule: string }

/** 題材。同じ id の和語の材料と熟語の材料は、同じ内容を持つ。 */
export type TrialTopic = {
  readonly id: string
  readonly material: TrialMaterial
  readonly requests: Readonly<Record<TrialTarget, string>>
}

export type TrialRun = {
  readonly target: TrialTarget
  readonly condition: TrialCondition["id"]
  readonly topic: string
  readonly material: TrialMaterial
  readonly model: string
  /** system の sha256 の先頭16桁。規則の文面が変わった保存済みの出力を再利用しないために持つ。 */
  readonly systemDigest: string
  readonly seconds: number
  readonly output:
    | { readonly kind: "written"; readonly text: string }
    | { readonly kind: "failed"; readonly error: string }
}

/**
 * 1出力の計測。判定の単位はレポートが1出力、セリフが1文。
 * 判定の値は accepted・rejected:<理由>・error（書き手の失敗）・unreadable（部品もセリフの配列も取り出せない）。
 */
export type TrialMeasure =
  | {
      readonly kind: "measured"
      readonly run: TrialRun
      readonly verdicts: readonly string[]
      readonly metric: TrialMetric
    }
  | { readonly kind: "unmeasured"; readonly run: TrialRun; readonly verdicts: readonly string[] }

export type TrialMetric = {
  readonly wagoVerbCount: number
  readonly sahenCount: number
  /** 差し戻しの段階と計測の段階の項目名（1出力の中で重複なし）。 */
  readonly detectedSpellings: readonly string[]
  /** 文末の「である」の数。 */
  readonly dearuCount: number
  /** 対比のファイルに出す文面。レポートは結論と見出し、セリフは場面の順のセリフ。 */
  readonly contrastLines: readonly string[]
  /** レポートだけ。セリフには字数の上限が無い。 */
  readonly reportLengths?: {
    readonly firstSentenceChars: number
    readonly headingMaxChars: number
  }
}

/** 対象 × 材料（all は材料の合計）× 条件の1行。率は整形のときに導出する。 */
export type TrialSummaryRow = {
  readonly target: TrialTarget
  readonly material: TrialMaterial | "all"
  readonly condition: TrialCondition["id"]
  readonly outputs: number
  readonly verdictCounts: Readonly<Record<string, number>>
  readonly measured: number
  readonly wagoVerbCount: number
  readonly sahenCount: number
  readonly detectedCount: number
  readonly dearuOutputs: number
  /** レポートだけ。1文目か見出しの最大が上限を超えた出力の数と、最大の字数。 */
  readonly lengthExcess?: {
    readonly outputs: number
    readonly firstSentenceMax: number
    readonly headingMax: number
  }
}

/** レポートの書き手の system。規則は本番の `report` の説明・カタログ・記法の後ろに連結する。 */
export function reportTrialSystem(condition: TrialCondition): string {
  return condition.id === "none"
    ? reportSystemPrompt()
    : `${reportSystemPrompt()}\n\n${ruleTextOf(condition)}`
}

/**
 * セリフの書き手の system。本番の仕事モードの append の中で語彙の規則を差し替え、規則の位置を本番と同じに保つ。
 * 記憶は空の口で組み、実物の会話を載せない。
 */
export function speechTrialSystem(condition: TrialCondition, persona: string): string {
  const append = takeSystemPromptAppend({
    persona,
    appearance: "",
    mode: { kind: "work", memory: EMPTY_WORK_MEMORY, reportBodyForm: "sections" },
  })
  const pieces = append.split(VOCABULARY_RULE_PROMPT)
  const [before, after] = pieces
  if (pieces.length !== 2 || before === undefined || after === undefined) {
    throw new Error(
      `仕事モードの append が語彙の規則をちょうど1回含まない（${String(pieces.length - 1)} 回）`,
    )
  }
  const swapped =
    condition.id === "none"
      ? `${before.trimEnd()}\n\n${after.trimStart()}`
      : `${before}${ruleTextOf(condition)}${after}`
  return `${SPEECH_TRIAL_INSTRUCTION}\n\n${swapped}`
}

/** 保存した1件を読む。崩れていれば `source` を添えて投げる。 */
export function parseTrialRun(raw: unknown, source: string): TrialRun {
  const parsed = trialRunSchema.safeParse(raw)
  if (!parsed.success) {
    throw new Error(`${source}: 試行の結果の形が崩れている\n${z.prettifyError(parsed.error)}`)
  }
  return parsed.data
}

/** 保存した1件を、本番の判定と計測の関数で測る。 */
export function measureTrialRun(run: TrialRun): TrialMeasure {
  if (run.output.kind === "failed") {
    return { kind: "unmeasured", run, verdicts: ["error"] }
  }
  switch (run.target) {
    case "report":
      return measureReport(run, run.output.text)
    case "speech":
      return measureSpeech(run, run.output.text)
  }
}

/** 対象 × 材料 × 条件の行と、対象 × 材料の合計 × 条件の行。出力の無い組は出さない。 */
export function summarizeTrial(measures: readonly TrialMeasure[]): readonly TrialSummaryRow[] {
  return TRIAL_TARGETS.flatMap((target) =>
    SUMMARY_MATERIALS.flatMap((material) =>
      TRIAL_CONDITION_IDS.flatMap((condition) => {
        const group = measures.filter(
          ({ run }) =>
            run.target === target &&
            run.condition === condition &&
            (material === "all" || run.material === material),
        )
        return group.length === 0 ? [] : [summaryRowOf({ target, material, condition }, group)]
      }),
    ),
  )
}

/** 標準出力の TSV。見出しの行と、集計の1行ずつ。 */
export function trialSummaryLines(rows: readonly TrialSummaryRow[]): readonly string[] {
  return [SUMMARY_HEADER, ...rows.map(summaryCells)].map((cells) => cells.join("\t"))
}

/** 対象 × 題材 × 材料ごとに、条件ごとの文面を並べた Markdown。 */
export function trialContrastMarkdown(measures: readonly TrialMeasure[]): string {
  const ordered = sortBy(
    measures,
    ({ run }) => TRIAL_TARGETS.indexOf(run.target),
    ({ run }) => run.topic,
    ({ run }) => TRIAL_MATERIALS.indexOf(run.material),
    ({ run }) => TRIAL_CONDITION_IDS.indexOf(run.condition),
  )
  const groups = groupBy(ordered, ({ run }) => `${run.target} / ${run.topic} / ${run.material}`)
  const blocks = Object.entries(groups).flatMap(([title, group]) => [
    `## ${title}`,
    ...group.flatMap(contrastBlock),
  ])
  return `${["# 語彙の試行の文面の対比", ...blocks].join("\n\n")}\n`
}

const SUMMARY_MATERIALS = [...TRIAL_MATERIALS, "all"] as const

const SPEECH_TRIAL_INSTRUCTION = [
  "あなたは tsukumo のキャラクターとして、依頼に並んだ架空の作業の場面ごとに、`speak` ツールの `text` に渡すセリフを書く。",
  "場面ごとにセリフを1つ、場面の順に書き、JSON の文字列の配列 1 つだけを出力する（説明文・コードフェンスは付けない）。",
].join("\n")

const EMPTY_WORK_MEMORY = {
  chatSummary: { read: () => undefined },
  readRecent: () => [],
  readbackLimits: { recentBytes: 0 },
} as const

const trialRunSchema = z.object({
  target: z.enum(TRIAL_TARGETS),
  condition: z.enum(TRIAL_CONDITION_IDS),
  topic: z.string().min(1),
  material: z.enum(TRIAL_MATERIALS),
  model: z.string().min(1),
  systemDigest: z.string().regex(/^[0-9a-f]{16}$/u),
  seconds: z.number().nonnegative(),
  output: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("written"), text: z.string() }),
    z.object({ kind: z.literal("failed"), error: z.string() }),
  ]),
}) satisfies z.ZodType<TrialRun>

const SUMMARY_HEADER = [
  "対象",
  "材料",
  "条件",
  "出力",
  "計測",
  "判定の内訳",
  "和語の動詞",
  "サ変",
  "述語の和語率",
  "語彙表の検出",
  "上限の超過",
  "「である」を含む出力",
] as const

const DEARU = /である(?=[。、）」]|$)/gmu

const speechLinesSchema = z.array(z.string().min(1)).min(1)

function ruleTextOf(condition: Exclude<TrialCondition, { readonly id: "none" }>): string {
  return condition.id === "production" ? VOCABULARY_RULE_PROMPT : condition.rule
}

/** 部品を取り出せた出力は、差し戻しでも `reportUsageEntryOf` と同じ組み立てで測る。 */
function measureReport(run: TrialRun, text: string): TrialMeasure {
  const judged = judgeReport(text, new Set())
  if (judged.components === undefined) {
    return { kind: "unmeasured", run, verdicts: ["unreadable"] }
  }
  const verdicts = [reportVerdictOf(judged)]
  const report = reportEvents(
    trialToolUseId(),
    { components: judged.components },
    EXPRESSIONS,
  ).find((event) => event.kind === "report")
  if (report === undefined) {
    return { kind: "unmeasured", run, verdicts }
  }
  const outline = reportOutline(staticReportComponents(report.components).components)
  const headings = outline.sections.flatMap((section) =>
    section.kind === "section" ? [section.heading] : [],
  )
  return {
    kind: "measured",
    run,
    verdicts,
    metric: {
      ...predicateCountsOf(report, outline),
      detectedSpellings: unique([
        ...plainWordSpellingsIn(report, outline),
        ...measuredWordSpellingsIn(report, outline),
      ]),
      dearuCount: dearuCountOf(reportProseSegmentsOf(report, outline)),
      contrastLines: [report.conclusion, ...headings.map((heading) => `見出し: ${heading}`)],
      reportLengths: {
        firstSentenceChars: report.conclusionSentenceChars[0] ?? 0,
        headingMaxChars: Math.max(0, ...headings.map((heading) => [...heading.trim()].length)),
      },
    },
  }
}

/** セリフは JSON の文字列の配列から取り出し、1文ずつ本番の `speak` の語彙の判定に掛ける。 */
function measureSpeech(run: TrialRun, text: string): TrialMeasure {
  const parsed = speechLinesSchema.safeParse(extractComponents(text))
  if (!parsed.success) {
    return { kind: "unmeasured", run, verdicts: ["unreadable"] }
  }
  const lines = parsed.data
  const counts = lines.map(predicateCountsInSpeech)
  return {
    kind: "measured",
    run,
    verdicts: lines.map((line) => {
      const { record } = judgeSpeechWording(line, [])
      return record.kind === "speech-rejected" ? `rejected:${record.reason}` : "accepted"
    }),
    metric: {
      wagoVerbCount: sumBy(counts, (count) => count.wagoVerbCount),
      sahenCount: sumBy(counts, (count) => count.sahenCount),
      detectedSpellings: unique(
        lines.flatMap((line) => [
          ...plainWordSpellingsInSpeech(line),
          ...measuredWordSpellingsInSpeech(line),
        ]),
      ),
      dearuCount: dearuCountOf(lines.flatMap(proseSegmentsOf)),
      contrastLines: lines.map((line, index) => `場面${String(index + 1)}: ${line}`),
    },
  }
}

function reportVerdictOf(judged: ReportJudgement): string {
  if (judged.kind === "accepted") {
    return "accepted"
  }
  return `rejected:${judged.codes.length > 0 ? judged.codes.join("+") : judged.stage}`
}

function trialToolUseId(): ToolUseId {
  const id = "vocabulary-trial"
  if (!isToolUseId(id)) {
    throw new Error(`試行の呼び出しの ID が綴りの規則に通らない: ${id}`)
  }
  return id
}

function dearuCountOf(segments: readonly string[]): number {
  return sumBy(segments, (segment) => [...segment.matchAll(DEARU)].length)
}

function contrastBlock(measure: TrialMeasure): readonly string[] {
  const lines =
    measure.kind === "measured"
      ? measure.metric.contrastLines.map((line) => `- ${line.replaceAll("\n", " ")}`)
      : ["- （計測なし）"]
  return [`### ${measure.run.condition}（${measure.verdicts.join(" ")}）`, lines.join("\n")]
}

function summaryRowOf(
  key: Pick<TrialSummaryRow, "target" | "material" | "condition">,
  group: readonly TrialMeasure[],
): TrialSummaryRow {
  const metrics = group.flatMap((measure) => (measure.kind === "measured" ? [measure.metric] : []))
  const lengths = metrics.flatMap((metric) => metric.reportLengths ?? [])
  return {
    ...key,
    outputs: group.length,
    verdictCounts: countBy(
      group.flatMap((measure) => measure.verdicts),
      identity(),
    ),
    measured: metrics.length,
    wagoVerbCount: sumBy(metrics, (metric) => metric.wagoVerbCount),
    sahenCount: sumBy(metrics, (metric) => metric.sahenCount),
    detectedCount: sumBy(metrics, (metric) => metric.detectedSpellings.length),
    dearuOutputs: metrics.filter((metric) => metric.dearuCount > 0).length,
    ...(key.target === "report"
      ? {
          lengthExcess: {
            outputs: lengths.filter(
              (length) =>
                length.firstSentenceChars > MAX_FIRST_SENTENCE ||
                length.headingMaxChars > MAX_HEADING,
            ).length,
            firstSentenceMax: Math.max(0, ...lengths.map((length) => length.firstSentenceChars)),
            headingMax: Math.max(0, ...lengths.map((length) => length.headingMaxChars)),
          },
        }
      : {}),
  }
}

function summaryCells(row: TrialSummaryRow): readonly string[] {
  return [
    row.target,
    row.material,
    row.condition,
    String(row.outputs),
    String(row.measured),
    Object.entries(row.verdictCounts)
      .toSorted(([left], [right]) => left.localeCompare(right))
      .map(([verdict, count]) => `${verdict}=${String(count)}`)
      .join(" "),
    String(row.wagoVerbCount),
    String(row.sahenCount),
    predicateRateText(row.wagoVerbCount, row.sahenCount),
    String(row.detectedCount),
    row.lengthExcess === undefined
      ? "-"
      : `${String(row.lengthExcess.outputs)}（1文目の最大 ${String(row.lengthExcess.firstSentenceMax)}/${String(MAX_FIRST_SENTENCE)}・見出しの最大 ${String(row.lengthExcess.headingMax)}/${String(MAX_HEADING)}）`,
    String(row.dearuOutputs),
  ]
}

function predicateRateText(wagoVerbCount: number, sahenCount: number): string {
  const predicates = wagoVerbCount + sahenCount
  return predicates === 0 ? "-" : `${((100 * wagoVerbCount) / predicates).toFixed(1)}%`
}
