// レポートの使われ方の集計が読む記録の1行の形と、疑似セッションの行の見分け方。
// 読むのは `MIN_FORMAT_VERSION` から現行の版までの行。
// 欄を足したら、下限の版の行に無い欄は `.optional()` で足し、下限を上げたら `.optional()` を外す。

import { z } from "zod"

import { REPORT_USAGE_FORMAT_VERSION } from "../../src/server/report/core/usage/report-usage-record.ts"

/** 読む版の下限。これより古い行は読まない。 */
const MIN_FORMAT_VERSION = 24

const figureFieldSchema = z.union([
  z.object({ figureKind: z.literal("none"), noneReason: z.string() }),
  z.object({ figureKind: z.string() }),
])

const argumentCharsSchema = z.object({
  total: z.number(),
  fields: z.record(z.string(), z.number()),
})

const recordShape = {
  blockKinds: z.array(z.string()),
  notations: z.array(z.string()),
  containedNotations: z.array(z.string()),
  escapeNotations: z.array(z.string()),
  unknownBlockCount: z.number(),
  blockFields: z.array(z.string()),
  /** 書くのをやめた欄で、古い行だけが持つ。 */
  hasModifiedFiles: z.boolean().optional(),
  hasBeforeAfterOrImage: z.boolean().optional(),
  hasComparisonOrImage: z.boolean().optional(),
  forTask: z.boolean(),
  hasFigure: z.boolean(),
  readImageWithoutImageBlock: z.boolean(),
  emphasisCount: z.number(),
  graphEdgeCount: z.number(),
  graphUnlabeledEdgeCount: z.number(),
  graphNodeCount: z.number(),
  hasUnverifiedCheck: z.boolean(),
  hasHowToVerify: z.boolean(),
  taskGenre: z.string(),
  taskOutcome: z.string(),
  hasFavor: z.boolean(),
  hasSourceReference: z.boolean(),
  shortTable: z.boolean(),
  sectionShapeTags: z.array(z.string()),
  forbiddenShapeSectionCount: z.number(),
  forbiddenShapeBlocks: z.array(
    z.object({ shapeTag: z.string(), blockKind: z.string(), count: z.number() }),
  ),
  argumentChars: argumentCharsSchema,
  inheritedFields: z.array(z.string()),
}

const versionSchema = z.number().int().min(MIN_FORMAT_VERSION).max(REPORT_USAGE_FORMAT_VERSION)

/** 受け付けた回の行。`keyFigures` の欄は、記録した行にだけある。 */
export const recordSchema = z
  .object({
    v: versionSchema,
    at: z.iso.datetime({ offset: true }),
    ...recordShape,
    sectionBlockKinds: z.array(z.array(z.string())),
    listStyles: z.array(z.string()),
    mermaidKinds: z.array(z.string()),
    driver: z.enum(["sdk", "fake"]),
    componentNames: z.array(z.string()),
    markdownNotationKinds: z.array(z.string()),
    parameterCount: z.number().default(0),
    expressionPropCount: z.number().default(0),
    hasKeyFigures: z.boolean().optional(),
    conclusionNumbersWithoutKeyFigures: z.boolean().optional(),
    /** 報告のパターン（版29から）。 */
    pattern: z.string().optional(),
    /** 地の文の和語の動詞とサ変の数（版31から）。 */
    predicateCounts: z.object({ wagoVerbCount: z.number(), sahenCount: z.number() }).optional(),
    /** 地の文で見つけた語彙表の計測の段階の項目名（版33から）。 */
    measuredWordSpellings: z.array(z.string()).optional(),
  })
  .and(figureFieldSchema)
export type UsageRecord = z.infer<typeof recordSchema>

/**
 * 版24までの行にだけある塊の種類と欄の名前。0件でも表に出し、`compare`・`compareRegion` と別の行として数える。
 * 前後を `compare` と数え始めたのは版25から。
 */
export const PAST_BLOCK_KINDS: readonly string[] = ["beforeAfter"]
export const PAST_BLOCK_FIELDS: readonly string[] = ["beforeAfterRegion"]

/** 前後の塊か画像があるか。版24までは別の名前の欄に持っていた。 */
export function hasComparisonOrImageOf(record: UsageRecord): boolean {
  return record.hasComparisonOrImage ?? record.hasBeforeAfterOrImage ?? false
}

export type KeyFiguresRow = {
  readonly forTask: boolean
  readonly hasKeyFigures: boolean
  readonly conclusionNumbersWithoutKeyFigures: boolean
}

/** `keyFigures` の欄を記録した行だけを、欄の揃った形で返す。 */
export function keyFiguresRowOf(record: UsageRecord): readonly KeyFiguresRow[] {
  const { forTask, hasKeyFigures, conclusionNumbersWithoutKeyFigures } = record
  return hasKeyFigures === undefined || conclusionNumbersWithoutKeyFigures === undefined
    ? []
    : [{ forTask, hasKeyFigures, conclusionNumbersWithoutKeyFigures }]
}

/** 差し戻した呼び出しの行（`kind: "rejected"`）。受け付けの行には `kind` が無い。 */
export const rejectionSchema = z.object({
  v: z.number().int().min(MIN_FORMAT_VERSION).max(REPORT_USAGE_FORMAT_VERSION),
  kind: z.literal("rejected"),
  at: z.iso.datetime({ offset: true }),
  reasons: z.array(z.string()),
  argumentChars: argumentCharsSchema,
  inheritedFields: z.array(z.string()),
  /** 次の呼び出しの結果（版22から）。欄の無い行と、次が来なかった行は持たない。 */
  nextCall: z.object({ reasons: z.array(z.string()), chars: z.number() }).optional(),
  /** 形の検査で落ちた欄（`tool-error` の行のうち、本文から取れたもの）。 */
  toolErrorFields: z.array(z.object({ field: z.string(), code: z.string() })).optional(),
  /** 理由に `plain-word` が入る行で見つけた語彙表の差し戻しの段階の綴り（版31から）。 */
  plainWordSpellings: z.array(z.string()).optional(),
})
export type RejectionRecord = z.infer<typeof rejectionSchema>

/** 通した呼び出しが当たった数えるだけの条の行（`kind: "counted"`。版21から）。 */
export const countedSchema = z.object({
  v: z.number().int().min(MIN_FORMAT_VERSION).max(REPORT_USAGE_FORMAT_VERSION),
  kind: z.literal("counted"),
  reasons: z.array(z.string()),
  /** 理由に `plain-word` が入る行で見つけた語彙表の差し戻しの段階の綴り（版31から）。 */
  plainWordSpellings: z.array(z.string()).optional(),
})
export type CountedRecord = z.infer<typeof countedSchema>

/** 語彙で差し戻したメインの `speak` の行（`kind: "speech-rejected"`。版32から）。 */
export const speechRejectionSchema = z.object({
  v: versionSchema,
  kind: z.literal("speech-rejected"),
  at: z.iso.datetime({ offset: true }),
  reason: z.string(),
  /** 理由が `plain-word` の行で見つけた語彙表の差し戻しの段階の綴り。空なら持たない。 */
  plainWordSpellings: z.array(z.string()).optional(),
})
export type SpeechRejectionRow = z.infer<typeof speechRejectionSchema>

/** 語彙表の計測の段階の語を見つけて通したメインの `speak` の行（`kind: "speech-counted"`。版33から）。 */
export const speechCountSchema = z.object({
  v: versionSchema,
  kind: z.literal("speech-counted"),
  measuredWordSpellings: z.array(z.string()),
})
export type SpeechCountRow = z.infer<typeof speechCountSchema>

/** 疑似セッションの印。`driver` を持たない行は `sessionId` が固定の値で見分ける。 */
const FAKE_SESSION_ID = "fake-session"

const fakeMarkSchema = z.object({
  driver: z.string().optional(),
  sessionId: z.string().optional(),
})

/** 疑似セッションの行か。`driver` を持つ行はそれで、持たない行は `sessionId` が固定の値か。 */
export function isFakeSessionRow(raw: unknown): boolean {
  const mark = fakeMarkSchema.safeParse(raw)
  if (!mark.success) {
    return false
  }
  return mark.data.driver === undefined
    ? mark.data.sessionId === FAKE_SESSION_ID
    : mark.data.driver === "fake"
}
