// いまのセッションのコンテキストの内訳。
// SDK の形をそのまま運ばず、画面が要る数と名前だけに写したのがここの型（SDK の戻り値 `getContextUsage()` からの写しと検証は駆動の側が1箇所で行う）。
// 運ぶのは数と名前（メモリファイルのパス・スキル名・MCP ツール名・分類の表示名）だけで、会話の文面は入らない（メッセージは分類1行の数として出るだけ）。

import { z } from "zod"

/**
 * 分類1行の種別。分類の判定はこれで行い、`name`（英語の表示名）では判定しない（SDK の型の説明に明記されている）。
 * `used` はコンテキストウィンドウを占める中身、`free` は残り、`buffer` は自動圧縮のために空けてある分、`deferred` はコンテキストウィンドウの外にあるツールの定義（数えはするが使用量には入らない）。
 */
export const CONTEXT_CATEGORY_KINDS = ["used", "free", "buffer", "deferred"] as const

export type ContextCategoryKind = (typeof CONTEXT_CATEGORY_KINDS)[number]

/** 分類1行（`name` は SDK が出す英語の表示名。日本語への置き換えは描く側が持つ）。 */
export type ContextUsageCategory = {
  readonly name: string
  readonly tokens: number
  readonly kind: ContextCategoryKind
}

/**
 * 内訳の表に並ぶ1件（MCP ツール・メモリファイル・スキル）。
 * `source` には、MCP はサーバ名、メモリファイルは種別（`Project` など）、スキルは出どころ（`userSettings` など）が入る。
 */
export type ContextUsageItem = {
  readonly name: string
  readonly source: string
  readonly tokens: number
}

/** メモリファイルの行のうち、自動の記憶の索引（`MEMORY.md`）の `source`。SDK の `memoryFiles[].type` の語。 */
export const AUTO_MEMORY_SOURCE = "AutoMem"

/** いまのセッションのコンテキストの内訳。 */
export type ContextUsage = {
  /** 内訳を計算したモデル（SDK が返す名前をそのまま）。 */
  readonly model: string
  /** 使っている量の見積もり（`used` の分類の合計）。 */
  readonly totalTokens: number
  /** 使用量を測る相手になるコンテキストウィンドウの大きさ（SDK の `rawMaxTokens`）。 */
  readonly maxTokens: number
  /** 使っている割合（0〜100+。SDK が丸めた値をそのまま）。 */
  readonly percentage: number
  /** 分類ごとの行（SDK が並べた順のまま）。 */
  readonly categories: readonly ContextUsageCategory[]
  readonly mcpTools: readonly ContextUsageItem[]
  readonly memoryFiles: readonly ContextUsageItem[]
  /** スキル1つずつ（トークンを持つスキルが無いときは空）。 */
  readonly skills: readonly ContextUsageItem[]
}

/**
 * 内訳の問い合わせの結果。
 * 「まだ起きていない」と「取れなかった」は分けない（どちらも画面ですることが同じで、待って取り直す）。
 */
export type ContextUsageReport =
  | { readonly kind: "ready"; readonly usage: ContextUsage }
  | { readonly kind: "unavailable" }
  /** 休止中で、返せる読めた値が無い。失敗ではなく、依頼を送ると読み直す。 */
  | { readonly kind: "hibernating" }

/** 取れなかったときの結果。 */
export const UNAVAILABLE_CONTEXT_USAGE = { kind: "unavailable" } satisfies ContextUsageReport

/** 休止中で読めた値が無いときの結果。 */
export const HIBERNATING_CONTEXT_USAGE = { kind: "hibernating" } satisfies ContextUsageReport

const contextUsageItemSchema = z.object({
  name: z.string(),
  source: z.string(),
  tokens: z.number(),
})

/** {@link ContextUsage} の形。 */
export const contextUsageSchema = z.object({
  model: z.string(),
  totalTokens: z.number(),
  maxTokens: z.number(),
  percentage: z.number(),
  categories: z
    .array(
      z.object({
        name: z.string(),
        tokens: z.number(),
        kind: z.enum(CONTEXT_CATEGORY_KINDS),
      }),
    )
    .readonly(),
  mcpTools: z.array(contextUsageItemSchema).readonly(),
  memoryFiles: z.array(contextUsageItemSchema).readonly(),
  skills: z.array(contextUsageItemSchema).readonly(),
})

/** 配る形そのもの。 */
export const contextUsageReportSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ready"), usage: contextUsageSchema }),
  z.object({ kind: z.literal("unavailable") }),
  z.object({ kind: z.literal("hibernating") }),
]) satisfies z.ZodType<ContextUsageReport>
