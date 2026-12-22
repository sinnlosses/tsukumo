// ハブのサイドバーの幅の可動域（`docs/architecture/screen-design/hub-page.md`「サイドバーの幅」）。単位は px で、サイドバーの右の線を含む。

const LIST_MIN_WIDTH_PX = 240

/** 覚えた幅が無いときの幅。ビューポートの幅に掛ける率と、その下限・上限。 */
const LIST_DEFAULT_RATIO = 0.24
const LIST_DEFAULT_MIN_PX = 280
const LIST_DEFAULT_MAX_PX = 400

/** 選んだ部屋の iframe に残す幅の下限。部屋の画面は 760px 以下で狭い画面の並びに切り替わる。 */
const ROOM_WIDE_MIN_WIDTH_PX = 761

/** 舞台の余白（`--hub-stage-padding`）。 */
const HUB_STAGE_PADDING_PX = 10

/** 部屋のマスの枠の太さ。 */
const ROOM_BORDER_PX = 1

/** ビューポートの幅のうち、サイドバーと部屋の iframe のどちらにも入らない幅（舞台の左右の余白と、マスの枠の左右）。 */
const LIST_VIEW_GUTTER_PX = 2 * HUB_STAGE_PADDING_PX + 2 * ROOM_BORDER_PX

/** つまみの ←→ で動かす幅。 */
export const HUB_LIST_WIDTH_STEP_PX = 24

/**
 * 覚えた幅（無ければ既定）を可動域に収めた今の幅と、可動域の下限・上限。
 * 部屋に `ROOM_WIDE_MIN_WIDTH_PX` を残せないビューポートでは上限が下限と同じになり、サイドバーは下限まで詰まる。
 */
export function hubListWidthRange(
  viewportWidth: number,
  savedPx?: number,
): { readonly now: number; readonly min: number; readonly max: number } {
  const min = LIST_MIN_WIDTH_PX
  const max = Math.max(min, viewportWidth - LIST_VIEW_GUTTER_PX - ROOM_WIDE_MIN_WIDTH_PX)
  const wanted =
    savedPx ??
    Math.min(LIST_DEFAULT_MAX_PX, Math.max(LIST_DEFAULT_MIN_PX, viewportWidth * LIST_DEFAULT_RATIO))
  return { now: Math.round(Math.min(max, Math.max(min, wanted))), min, max }
}
