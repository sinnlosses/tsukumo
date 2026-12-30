// 割合の横棒（share）の寸法と、描く前に入れ物へ持たせる高さの見積もり。

export const SHARE_BAR_THICKNESS = 36
/** 行が2つ以上の share の、1行の棒の太さ。下辺に付く注記の輪が、中央の割合の字に掛からない太さにする。 */
export const SHARE_ROW_BAR_THICKNESS = 28
/** 1行の share の、棒の上下の余白。 */
export const SHARE_BAR_MARGIN = 12

/** 1行の share の、棒の下の部分の名前1段の高さ。 */
const PART_NAME_ROW_HEIGHT = 26
/** 行が2つ以上の share の、棒・行の名前1段・行の間隔を合わせた1行の高さ。 */
const ROW_HEIGHT = SHARE_ROW_BAR_THICKNESS + 33
/** 行が2つ以上の share の、先頭の行の名前が帯の上にはみ出す分。 */
const ROW_TOP_OVERHANG = 2.5
const LEGEND_ONE_ROW_HEIGHT = 24

/**
 * 注記と、名前の折り返しの段数は図の幅と字の幅が要るので含めない。
 * 描いたあとの高さは `fitShareHeight` が決める。
 */
export function shareHeightOf(seriesCount: number): number {
  if (seriesCount < 2) {
    return SHARE_BAR_MARGIN * 2 + SHARE_BAR_THICKNESS + PART_NAME_ROW_HEIGHT
  }
  return Math.round(seriesCount * ROW_HEIGHT + ROW_TOP_OVERHANG + LEGEND_ONE_ROW_HEIGHT)
}
