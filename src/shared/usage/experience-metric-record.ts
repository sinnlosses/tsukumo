// 進行の計測値を記録に残すときの行の形。
// 1行は、閉じた依頼1つ（`conclusion`）か、つまずきからの立ち直り1回（`recovery`）か、
// 仕切りを離した1回（`split`）か、最終レポートを閉じてから次の依頼までの読む時間（`reading`）。
//
// この記録に書いてよいもの:
//
// - 数（ミリ秒・回数・字数・率）・有無・時刻・セッションID
// - 局面の名前（`ConversationMoment` の値）
// - 仕切りの名前（`SPLIT_DIVIDERS` の固定の3語）と、仕切りの比率（%）
//
// 書かないもの:
//
// - 依頼の文面・セリフ・レポート・ツールの引数と結果は1文字も入らない。
//   型に自由な文字列の口を作らないことで、あとから足せないようにしてある

import { z } from "zod"

/** 行の形の版。形を変えたら上げ、古い行と見分ける。 */
export const EXPERIENCE_METRIC_FORMAT_VERSION = 5 satisfies number

/**
 * 読める版。版1は `split` の行が無い時代、版2は `reading` の行が無い時代の行で、`conclusion`・`recovery` の形は版3と同じ。
 * 版4は読まずに落とす。版5の `conclusion` の行は、ワークプランの見積もりと付帯の欄を持つ。
 */
const readableVersionSchema = z.literal([1, 2, 3, EXPERIENCE_METRIC_FORMAT_VERSION])

/** 会話の画面の3つの仕切り（固定の語彙）。表に並べる順でもある。 */
export const SPLIT_DIVIDERS = [
  "topLeft",
  "rowTop",
  "bottomLeft",
] as const satisfies readonly string[]

export type SplitDivider = (typeof SPLIT_DIVIDERS)[number]

/** 閉じた依頼が行き着いた局面（`ConversationMoment` のうち閉じた2つ）。 */
const closedMomentSchema = z.enum(["deliver", "stumble"])

export type ClosedMoment = z.infer<typeof closedMomentSchema>

const isoAtSchema = z.iso.datetime({ offset: true })

/** 依頼1つを送ってから、そのやり取りが閉じるまで。 */
const conclusionRecordSchema = z
  .object({
    v: readableVersionSchema,
    /** ISO 8601（オフセット付き）。閉じた時刻。 */
    at: isoAtSchema,
    /** claude 側のセッションID。 */
    sessionId: z.string(),
    kind: z.literal("conclusion"),
    moment: closedMomentSchema,
    /** 依頼を送ってから閉じるまで。 */
    untilConclusionMs: z.number(),
    /** そのうち、答え待ち（局面が `ask`）で止まっていた時間の合計。 */
    askingMs: z.number(),
    /** 答え待ちに入った回数（重なったお伺いは1回）。 */
    askCount: z.number(),
    /** 依頼の中で最初に受け取った見積もり（分）。無い依頼は持たない。 */
    estimate: z.object({ minMinutes: z.number(), maxMinutes: z.number() }).readonly().optional(),
    /** 委譲したか。版5の行はいつも持ち、版3以前の行には無い。 */
    delegated: z.boolean().optional(),
    /** ワークプランのフェーズの数。版5の行はいつも持ち、版3以前の行には無い。 */
    phaseCount: z.number().optional(),
    /** `report` のフェーズの閉じ方が `stopped` だったか。版5の行はいつも持ち、版3以前の行には無い。 */
    planStopped: z.boolean().optional(),
  })
  .readonly()

/** つまずいて（局面が `stumble`）から、次に `deliver` で閉じるまで。 */
const recoveryRecordSchema = z
  .object({
    v: readableVersionSchema,
    /** ISO 8601（オフセット付き）。立ち直った時刻。 */
    at: isoAtSchema,
    sessionId: z.string(),
    kind: z.literal("recovery"),
    /** そのあいだに依頼を送った回数と、起こし直した回数の和。 */
    hands: z.number(),
    untilRecoveryMs: z.number(),
  })
  .readonly()

/** 仕切りを離した1回。動かしている途中は書かない。 */
const splitRecordSchema = z
  .object({
    v: z.literal([2, 3, EXPERIENCE_METRIC_FORMAT_VERSION]),
    /** ISO 8601（オフセット付き）。離した時刻。 */
    at: isoAtSchema,
    sessionId: z.string(),
    kind: z.literal("split"),
    divider: z.enum(SPLIT_DIVIDERS),
    /** 離したときの比率（%）。 */
    releasedPercent: z.number(),
    /** 動かす前の比率（%）。 */
    previousPercent: z.number(),
  })
  .readonly()

/** 最終レポートを閉じてから、次の依頼を送るまで。本文は残さず、字数・表率・図の有無だけを持つ。 */
const readingRecordSchema = z
  .object({
    v: z.literal([3, EXPERIENCE_METRIC_FORMAT_VERSION]),
    /** ISO 8601（オフセット付き）。次の依頼を送った時刻。 */
    at: isoAtSchema,
    sessionId: z.string(),
    kind: z.literal("reading"),
    /** 最終レポートが閉じた時刻から次の依頼までの秒数。 */
    readingSeconds: z.number(),
    /** 本文（節）の字数。 */
    bodyChars: z.number(),
    /** セクションの部品のうち表の割合（0〜1）。塊が無ければ 0。 */
    tableRate: z.number(),
    /** 図（図の部品か `figure`）があったか。 */
    hasDiagram: z.boolean(),
  })
  .readonly()

/** JSONL に書く1行の形。 */
export const experienceMetricRecordSchema = z.discriminatedUnion("kind", [
  conclusionRecordSchema,
  recoveryRecordSchema,
  splitRecordSchema,
  readingRecordSchema,
])

export type ExperienceMetricRecord = z.infer<typeof experienceMetricRecordSchema>
