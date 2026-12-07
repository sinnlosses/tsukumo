// 表（`table`）の `tag` の字に札の色を割り当てる。

import { unique } from "remeda"

import { tableRowCells } from "./report-block-comparison.ts"
import type { LeafComponent } from "./report-block.ts"

const TAG_TONE_COUNT = 5
const TAG_TONE_NONE = "tag-none"

/** `tag` の字 → 札の色の class（`tag-1`〜`tag-5`、6 種目以降は `tag-none`）。 */
export type TagTones = ReadonlyMap<string, string>

/** レポート全体の表の `tag` の字を、出現順に色へ割り当てる（同じ字は表をまたいでも同じ色）。 */
export function tagTonesOf(blocks: readonly LeafComponent[]): TagTones {
  const tags = blocks
    .flatMap((block) => (block.kind === "table" ? block.rows.flatMap(tableRowCells) : []))
    .flatMap((cell) => (typeof cell === "object" && "tag" in cell ? [cell.tag] : []))
  return new Map(
    unique(tags).map((tag, index) => [
      tag,
      index < TAG_TONE_COUNT ? `tag-${String(index + 1)}` : TAG_TONE_NONE,
    ]),
  )
}
