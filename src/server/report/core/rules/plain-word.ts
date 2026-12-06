// レポートの本文と `speak` のセリフの語彙プロファイル（読み手の想定と語彙表）。
// 用語集の表（docs/glossary/plain-word-reject-table.md・plain-word-count-table.md）はここから書き直す。

import { COINED_PLAIN_WORDS } from "./plain-word-coined.ts"
import { MEASURED_PLAIN_WORDS } from "./plain-word-measured.ts"

export const VOCABULARY_READER = "語彙表は、実務経験のある日本人エンジニアを読み手に想定する。"

/** coined は独自用語、wago-verb は和語の動詞、abbreviation は短縮語、literal は直訳。 */
export type PlainWordKind = "coined" | "wago-verb" | "abbreviation" | "literal"

/** count は検出を使用記録に残すだけで、reject は呼び出しを差し戻す。 */
export type PlainWordStage = "count" | "reject"

/**
 * substring は綴りの部分一致。
 * standalone は前後の字が漢字の箇所を除く（「画」を「画面」「計画」で、「節」を「季節」「調節」で見つけない）。
 * word は `Intl.Segmenter` の語が綴りと一致する箇所（「札」を「名札」で見つけない）。
 * stem は語幹の正規表現 `pattern` に当たる箇所（活用で語尾が変わる和語の動詞）。
 */
export type PlainWordMatch = "substring" | "standalone" | "word" | "stem"

type PlainWordBase = {
  /** 項目名。表の中で一意で、使用記録と差し戻しの文面はこの綴りで引く。 */
  readonly spelling: string
  readonly replacement: string
  readonly meaning: string
  readonly kind: PlainWordKind
  readonly stage: PlainWordStage
}

export type PlainWord =
  | (PlainWordBase & { readonly match: Exclude<PlainWordMatch, "stem"> })
  /** `pattern` は捕獲の括弧を持たない。`g` 付きなので `.test()`・`.exec()` に渡さない（`lastIndex` が残る）。 */
  | (PlainWordBase & { readonly match: "stem"; readonly pattern: RegExp })

/** 定着した和語の技術用語。差し戻しの段階の照合の後、計測の段階の照合の前に本文から除く。 */
export const ALLOWED_WORDS = [
  "読み込み",
  "呼び出し",
  "戻り値",
  "絞り込み",
  "始め方",
  "書き込み",
  "取り出し",
  "受け渡し",
  "振り分け",
] as const satisfies readonly string[]

export const PLAIN_WORDS = [
  ...COINED_PLAIN_WORDS,
  ...MEASURED_PLAIN_WORDS,
] as const satisfies readonly PlainWord[]
