// 診断ログの1行の形（型だけ）。不具合の経緯を手元で追うための足跡で、外へは送らない。
//
// この記録に書いてよいもの:
//
// - 数（時刻・駆動の代）
// - 決まった語（リテラルの合併。イベントの種類の名前など）
// - コードの識別子の形に限った名前（ブラウザの例外の束のファイル名と React の部品名。正規表現で形を締める）
//
// 書かないもの:
//
// - 依頼の文面・セリフ・レポート・ツールの引数と結果・エラーのメッセージは1文字も入らない。
//   どの欄にも任意の文字列を受ける型を置かないことで、あとから足せないようにしてある

import { z } from "zod"

import { isSessionEventKind } from "../session/session-event-kind.ts"
import type { SessionEvent } from "../session/session-event.ts"
import { type HibernationFootprint, hibernationFootprintSchema } from "./hibernation.ts"
import {
  type LoopRenewalSkippedFootprint,
  loopRenewalSkippedFootprintSchema,
} from "./loop-renewal.ts"
import { type PresentSceneFootprint, presentSceneFootprintSchema } from "./present-scene.ts"
import {
  type RecommendationPressedFootprint,
  recommendationPressedFootprintSchema,
} from "./recommendation-pressed.ts"
import {
  type ReportGateBlockFootprint,
  reportGateBlockFootprintSchema,
} from "./report-gate-block.ts"
import {
  type SwallowedFailureFootprint,
  swallowedFailureFootprintSchema,
} from "./swallowed-failure.ts"
import { type SynopsisTrimFootprint, synopsisTrimFootprintSchema } from "./synopsis-trim.ts"
import {
  type ToolHookDurationFootprint,
  toolHookDurationFootprintSchema,
} from "./tool-hook-duration.ts"
import { type WelcomeWritingFootprint, welcomeWritingFootprintSchema } from "./welcome-writing.ts"

/** 行の形の版。形を変えたら上げ、古い行と見分ける。 */
export const DIAGNOSTIC_FORMAT_VERSION = 1 satisfies number

/** ブラウザの例外を拾った経路。 */
const BROWSER_ERROR_ROUTES = ["onerror", "unhandledrejection", "render-failure"] as const
export type BrowserErrorRoute = (typeof BROWSER_ERROR_ROUTES)[number]

/** `error.name` の既知の名前。知らない名前は `"other"` に写す。 */
const BROWSER_ERROR_NAMES = [
  "Error",
  "TypeError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "EvalError",
  "URIError",
  "other",
] as const
export type BrowserErrorName = (typeof BROWSER_ERROR_NAMES)[number]

/** スタックの1フレームの出どころ。ページと同じオリジンかどうかに写す。 */
const BROWSER_ERROR_ORIGINS = ["bundle", "other"] as const

/** 運ぶスタックフレームの数の上限。 */
export const DIAGNOSTIC_BROWSER_ERROR_MAX_FRAMES = 5

/** 行・列の数の上限。 */
const DIAGNOSTIC_BROWSER_ERROR_MAX_POSITION = 10_000_000

const browserErrorPositionSchema = z
  .number()
  .int()
  .min(0)
  .max(DIAGNOSTIC_BROWSER_ERROR_MAX_POSITION)

/** 束のファイル名（入口と `import()` のチャンク）の形。組み立てが付ける名前だけが通り、空白や日本語は通らない。 */
export const BROWSER_ERROR_FILE_PATTERN = /^[A-Za-z0-9_-]{1,64}\.js$/u

const browserErrorFrameSchema = z.object({
  origin: z.enum(BROWSER_ERROR_ORIGINS),
  line: browserErrorPositionSchema,
  column: browserErrorPositionSchema,
  /** 出どころが `bundle` のときの束のファイル名。この欄を足す前の行には無い。 */
  file: z.string().regex(BROWSER_ERROR_FILE_PATTERN).optional(),
})

/** スタックの1フレーム。出どころ（閉じた合併）と行・列の数と、束のファイル名だけを持つ。 */
export type BrowserErrorFrame = z.infer<typeof browserErrorFrameSchema>

/** React の部品の名前の形（大文字で始まる識別子）。 */
export const BROWSER_ERROR_COMPONENT_PATTERN = /^[A-Z][A-Za-z0-9_$]{0,63}$/u

/** 運ぶ部品の名前の数の上限（落ちた部品から根へ向かう順）。 */
export const DIAGNOSTIC_BROWSER_ERROR_MAX_COMPONENTS = 8

export const browserErrorReportSchema = z.object({
  route: z.enum(BROWSER_ERROR_ROUTES),
  errorName: z.enum(BROWSER_ERROR_NAMES),
  frames: z.array(browserErrorFrameSchema).max(DIAGNOSTIC_BROWSER_ERROR_MAX_FRAMES).readonly(),
  /** 描画の失敗で React が渡す部品の並び（落ちた部品から根へ）。この欄を足す前の行と、部品の並びが無い経路には無い。 */
  components: z
    .array(z.string().regex(BROWSER_ERROR_COMPONENT_PATTERN))
    .max(DIAGNOSTIC_BROWSER_ERROR_MAX_COMPONENTS)
    .readonly()
    .optional(),
})

/** ブラウザが運ぶ、例外1件の中身（経路・`error.name`・スタックの先頭数フレーム・部品の並び）。 */
export type BrowserErrorReport = z.infer<typeof browserErrorReportSchema>

const browserErrorFootprintSchema = browserErrorReportSchema.extend({
  flow: z.literal("browser-error"),
  /** 畳んだ時刻（エポックミリ秒）。 */
  at: z.number(),
})

/** ブラウザの例外を1件畳んだこと。 */
export type BrowserErrorFootprint = Readonly<z.infer<typeof browserErrorFootprintSchema>>

const sessionEventFootprintSchema = z.object({
  flow: z.literal("session-event"),
  /** 畳んだ時刻（エポックミリ秒）。 */
  at: z.number(),
  /** そのイベントを生んだ駆動が、プロセスを起こしてから何代目か（1から）。 */
  generation: z.number(),
  kind: z.custom<SessionEvent["kind"]>(isSessionEventKind),
})

/** 駆動から届いた `SessionEvent` を1件畳んだこと。中身は持たない。 */
export type SessionEventFootprint = Readonly<z.infer<typeof sessionEventFootprintSchema>>

const promptDelayFootprintSchema = z.object({
  flow: z.literal("prompt-delay"),
  /** Claude Code から最初のメッセージを受けた時刻（エポックミリ秒）。 */
  at: z.number(),
  /** 依頼を SDK へ渡した時刻（エポックミリ秒）。 */
  pushedAt: z.number(),
  /** 渡す手順に入ってから `push` を終えるまで。この欄を足す前の行には無い。 */
  prepareMs: z.number().optional(),
  /** 渡してから SDK が書き終えるまで。 */
  writeMs: z.number(),
  /** 書き終えてから Claude Code の最初のメッセージが届くまで。 */
  replyMs: z.number(),
})

/** 依頼を SDK へ渡してから Claude Code が受け取るまでが遅れたこと。区間のミリ秒だけを持つ。 */
export type PromptDelayFootprint = Readonly<z.infer<typeof promptDelayFootprintSchema>>

/** 足跡の1件（書き出す前。版を持たない）。`flow` が流れの判別子。 */
export type DiagnosticEntry =
  | SessionEventFootprint
  | BrowserErrorFootprint
  | SwallowedFailureFootprint
  | PromptDelayFootprint
  | WelcomeWritingFootprint
  | SynopsisTrimFootprint
  | ReportGateBlockFootprint
  | RecommendationPressedFootprint
  | ToolHookDurationFootprint
  | PresentSceneFootprint
  | HibernationFootprint
  | LoopRenewalSkippedFootprint

const VERSION = { v: z.literal(DIAGNOSTIC_FORMAT_VERSION) }

/** 記録の1行の形。流れごとの schema に版を足して束ねる。 */
export const diagnosticRecordSchema = z.discriminatedUnion("flow", [
  sessionEventFootprintSchema.extend(VERSION),
  browserErrorFootprintSchema.extend(VERSION),
  swallowedFailureFootprintSchema.extend(VERSION),
  promptDelayFootprintSchema.extend(VERSION),
  welcomeWritingFootprintSchema.extend(VERSION),
  synopsisTrimFootprintSchema.extend(VERSION),
  reportGateBlockFootprintSchema.extend(VERSION),
  recommendationPressedFootprintSchema.extend(VERSION),
  toolHookDurationFootprintSchema.extend(VERSION),
  presentSceneFootprintSchema.extend(VERSION),
  hibernationFootprintSchema.extend(VERSION),
  loopRenewalSkippedFootprintSchema.extend(VERSION),
])

/** JSONL に書く1行の形。 */
export type DiagnosticRecord = z.infer<typeof diagnosticRecordSchema>

/** 外から届いた `error.name` を、既知の名前の合併（知らなければ `"other"`）に写す。 */
export function toBrowserErrorName(name: string): BrowserErrorName {
  return isBrowserErrorName(name) ? name : "other"
}

function isBrowserErrorName(value: string): value is BrowserErrorName {
  return BROWSER_ERROR_NAMES.some((name) => name === value)
}
