// レポートのミニマップで、変えた大の箱の中に並べる札の寸法。
// 箱を伸ばす高さ（`extraHeights`）と、札1つ1つの座標・字の行を決める。

import { REPORT_BOX_INNER_WIDTH } from "./architecture-map-geometry.ts"
import { wrappedLines } from "./architecture-map-title-wrap.ts"
import type { MiddleTag, MiddleTags } from "./report-middle-tag.ts"

/** 札の字の大きさ（px）。 */
export const MIDDLE_TAG_FONT = 12

/** 札を並べる箱の内側の幅。 */
const MIDDLE_TAG_BOX_WIDTH = REPORT_BOX_INNER_WIDTH
/** 箱の縁から札までの横の余白と、札の字の横の余白。 */
const SIDE = 6
const PAD_X = 6
const PAD_Y = 4
const LINE_HEIGHT = MIDDLE_TAG_FONT * 1.3
/** 名前の行の下と最初の札のあいだ・札どうしのあいだ。 */
const GAP = 4
const BOTTOM_PAD = 6

type BoxFrame = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** 札1つの座標と、折り返した字の行。 */
export type MiddleTagRow = BoxFrame & {
  readonly tag: MiddleTag
  readonly lines: readonly string[]
}

/** 大の箱を伸ばす高さ。札が無ければ 0。 */
export function middleTagsExtraHeightOf(
  middle: MiddleTags,
  boxWidth: number = MIDDLE_TAG_BOX_WIDTH,
): number {
  if (middle.tags.length === 0) {
    return 0
  }
  const tags = middle.tags.reduce((sum, tag) => sum + GAP + tagHeightOf(tag, boxWidth), 0)
  return tags + (middle.rest > 0 ? GAP + LINE_HEIGHT : 0) + BOTTOM_PAD
}

/** 伸ばした大の箱の中の、札の座標と「ほか n つ」の基線。札は箱の下側に上から並ぶ。 */
export function middleTagLayoutOf(
  middle: MiddleTags,
  rect: BoxFrame,
): {
  readonly rows: readonly MiddleTagRow[]
  readonly rest?: { readonly x: number; readonly baseline: number }
} {
  // 字の折り返しと高さは、箱を伸ばした高さ（`middleTagsExtraHeightOf` の既定の幅）と同じ幅で数える
  let y = rect.y + rect.height - middleTagsExtraHeightOf(middle)
  const rows = middle.tags.map((tag): MiddleTagRow => {
    const lines = tagLinesOf(tag, MIDDLE_TAG_BOX_WIDTH)
    const height = tagHeightOf(tag, MIDDLE_TAG_BOX_WIDTH)
    const row = { tag, lines, x: rect.x + SIDE, y: y + GAP, width: rect.width - SIDE * 2, height }
    y += GAP + height
    return row
  })
  return {
    rows,
    ...(middle.rest > 0
      ? { rest: { x: rect.x + SIDE + PAD_X, baseline: y + GAP + MIDDLE_TAG_FONT } }
      : {}),
  }
}

/** 札の字の左端から数えた x と、1行目の基線の差。 */
export function middleTagTextOf(row: MiddleTagRow): {
  readonly x: number
  readonly baselines: readonly number[]
} {
  return {
    x: row.x + PAD_X,
    baselines: row.lines.map(
      (_, index) => row.y + PAD_Y + (index + 0.5) * LINE_HEIGHT + MIDDLE_TAG_FONT * 0.35,
    ),
  }
}

function tagLinesOf(tag: MiddleTag, boxWidth: number): readonly string[] {
  const label = `${tag.title} ${tag.count.added + tag.count.other}`
  return wrappedLines(label, (boxWidth - (SIDE + PAD_X) * 2) / MIDDLE_TAG_FONT)
}

function tagHeightOf(tag: MiddleTag, boxWidth: number): number {
  return PAD_Y * 2 + Math.max(1, tagLinesOf(tag, boxWidth).length) * LINE_HEIGHT
}
