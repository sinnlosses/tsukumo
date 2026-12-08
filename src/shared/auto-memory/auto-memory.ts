// Claude Code が自分で書く自動の記憶を、本文ごと写した形。
// 記憶の本文は会話と同じ扱いで、127.0.0.1 のビューへ出すだけにする。セッションの状態・診断ログ・記録には入れない。

import { z } from "zod"

/** 頭の `type` のうち、Claude Code が書く語。 */
export const AUTO_MEMORY_TYPE_VALUES = ["user", "feedback", "project", "reference"] as const

const autoMemoryTypeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("known"), value: z.enum(AUTO_MEMORY_TYPE_VALUES) }).readonly(),
  z.object({ kind: z.literal("other"), raw: z.string() }).readonly(),
  z.object({ kind: z.literal("none") }).readonly(),
])

export type AutoMemoryType = z.infer<typeof autoMemoryTypeSchema>

const autoMemoryEntrySchema = z
  .object({
    /** ディレクトリ直下の名前。記憶1件を引く鍵 */
    fileName: z.string(),
    title: z.string(),
    description: z.string().optional(),
    type: autoMemoryTypeSchema,
    updatedAtEpochMilliseconds: z.number(),
    /** `MEMORY.md` が名指すか */
    indexed: z.boolean(),
    /** 頭を外した Markdown */
    body: z.string(),
  })
  .readonly()

export type AutoMemoryEntry = z.infer<typeof autoMemoryEntrySchema>

export const autoMemoryReportSchema = z.discriminatedUnion("kind", [
  /** 内訳がまだ取れない・保存先が読めなかった。待って取り直す */
  z.object({ kind: z.literal("unavailable") }).readonly(),
  /** 内訳に絶対パスの `MEMORY.md` の自動の記憶の行が無い */
  z.object({ kind: z.literal("not-loaded") }).readonly(),
  /** entries は表示の順。索引が名指す順 → 索引に無いファイルを更新の新しい順（同時刻は名前順） */
  z
    .object({
      kind: z.literal("ready"),
      directory: z.string(),
      entries: z.array(autoMemoryEntrySchema).readonly(),
    })
    .readonly(),
])

export type AutoMemoryReport = z.infer<typeof autoMemoryReportSchema>
