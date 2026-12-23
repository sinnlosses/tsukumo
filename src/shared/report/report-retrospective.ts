// `report` の欄 `retrospective`（ワークフローの振り返りのフェーズの結果）の形。形の出どころはここだけ。
// 本文の節（`sections`）とは別の欄で受け、見出し「振り返り」の節として最後に描く。フェーズの名前は見ない（欄があるときだけ描く）。

import { z } from "zod"

import { partCardNote } from "./part-card-note.ts"
import { nonEmpty, omittable } from "./report-block-field.ts"
import { namedWriterBlockSchema } from "./report-block.ts"

export const reportRetrospectiveSchema = z.object({
  summary: partCardNote(nonEmpty(z.string().trim()), "結果を1〜2文で"),
  drafts: partCardNote(omittable(z.array(nonEmpty(z.string().trim())), []), "登録したドラフトのID"),
  blocks: partCardNote(
    omittable(z.array(namedWriterBlockSchema), []),
    "結果の根拠に図・表・コードが要るときだけ。sections の blocks と同じ部品",
  ),
})

/** 振り返りの節の末尾に描く、登録したドラフトの行。 */
export function retrospectiveDraftsLine(drafts: readonly string[]): string {
  return `登録したドラフト: ${drafts.map((id) => `\`${id}\``).join("、")}`
}
