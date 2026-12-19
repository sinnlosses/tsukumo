// レポートの押せるパスに重ねたときに照らし合わせに出す、git 管理下のファイルの中身。
// `MAX_WHOLE_FILE_LINES` 行以下のファイルは全文を運ぶ。
// 超えたら、行番号つきの頼みには指した行の前後の抜き書きと全行数を、行番号の無い頼みには全行数だけを運ぶ。
// リポジトリのファイルの中身なので、ログには出さない。

import { z } from "zod"

import { MAX_REPOSITORY_PATH_LENGTH } from "./repository-file-list.ts"

/** 全文を運ぶファイルの行数の上限。超えたら抜き書きか全行数だけを運ぶ。 */
export const MAX_WHOLE_FILE_LINES = 500

/** 抜き書きの行数の上限。 */
export const MAX_EXCERPT_LINES = 15

/** 1行として運ぶ字数（コードポイント）の上限。超えた分は落として `truncated` を立てる。 */
export const MAX_EXCERPT_LINE_LENGTH = 200

/** 頼める行番号の上限。形の検査ではなく素朴な上限。 */
const MAX_LINE_NUMBER = 10_000_000

const lineNumberSchema = z.number().int().min(1).max(MAX_LINE_NUMBER)

const pathSchema = z.string().min(1).max(MAX_REPOSITORY_PATH_LENGTH)

export const fileExcerptRequestSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("file"), path: pathSchema }),
  z
    .object({
      kind: z.literal("lines"),
      path: pathSchema,
      startLine: lineNumberSchema,
      endLine: lineNumberSchema,
    })
    .refine((request) => request.endLine >= request.startLine),
])

/**
 * 頼む範囲。行番号の無いパスはファイル全体。
 * 行番号つきは指した行（`path:12` なら 12 から 12、`path:10-14` なら 10 から 14）。
 */
export type FileExcerptScope =
  | { readonly kind: "file" }
  | { readonly kind: "lines"; readonly startLine: number; readonly endLine: number }

export type FileExcerptRequest = {
  /** cwd 相対のパス。 */
  readonly path: string
} & FileExcerptScope

export type FileExcerptLine = {
  /** 1 から数えた行番号。 */
  readonly number: number
  readonly text: string
  /** 字数の上限で後ろを落としたか。 */
  readonly truncated: boolean
}

/** 中身を出さない理由。 */
const FILE_EXCERPT_UNAVAILABLE_REASONS = ["untracked", "too-large", "binary", "unreadable"] as const

export type FileExcerptUnavailableReason = (typeof FILE_EXCERPT_UNAVAILABLE_REASONS)[number]

export type FileExcerpt =
  /** {@link MAX_WHOLE_FILE_LINES} 行以下のファイルの全行（行番号つきの頼みでも全行）。全行数は `lines.length`。 */
  | { readonly kind: "whole-file"; readonly lines: readonly FileExcerptLine[] }
  /** {@link MAX_WHOLE_FILE_LINES} 行を超えるファイルの、指した行の前後（{@link MAX_EXCERPT_LINES} 行まで）と全行数。 */
  | {
      readonly kind: "excerpt"
      readonly lines: readonly FileExcerptLine[]
      readonly lineCount: number
    }
  /** {@link MAX_WHOLE_FILE_LINES} 行を超えるファイルを、行番号なしで頼んだ。 */
  | { readonly kind: "too-many-lines"; readonly lineCount: number }
  /** 指した行の頭がファイルの行数を超えている（レポートを書いたあとにファイルが縮んだ）。 */
  | { readonly kind: "out-of-range"; readonly lineCount: number }
  | { readonly kind: "unavailable"; readonly reason: FileExcerptUnavailableReason }

export const UNREADABLE_FILE_EXCERPT = {
  kind: "unavailable",
  reason: "unreadable",
} as const satisfies FileExcerpt

const fileExcerptLineSchema = z.object({
  number: lineNumberSchema,
  // `max` は UTF-16 の単位で数えるので、コードポイントの上限の2倍。
  text: z.string().max(MAX_EXCERPT_LINE_LENGTH * 2),
  truncated: z.boolean(),
})

const overWholeFileLineCountSchema = z
  .number()
  .int()
  .min(MAX_WHOLE_FILE_LINES + 1)

export const fileExcerptSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("whole-file"),
    lines: z.array(fileExcerptLineSchema).max(MAX_WHOLE_FILE_LINES).readonly(),
  }),
  z.object({
    kind: z.literal("excerpt"),
    lines: z.array(fileExcerptLineSchema).max(MAX_EXCERPT_LINES).readonly(),
    lineCount: overWholeFileLineCountSchema,
  }),
  z.object({ kind: z.literal("too-many-lines"), lineCount: overWholeFileLineCountSchema }),
  z.object({ kind: z.literal("out-of-range"), lineCount: z.number().int().nonnegative() }),
  z.object({ kind: z.literal("unavailable"), reason: z.enum(FILE_EXCERPT_UNAVAILABLE_REASONS) }),
])
