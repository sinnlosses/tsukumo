// 読み手がメインビューの末尾を見ているか、上へ送って読んでいるか。
// 追従・完了の移動・「末尾へ」の口は、この値を読む。

import type { ReadingAnchor } from "./reading-anchor.ts"

/** 下端からこれだけ離れたら、上へ送って読んでいるとみなす（px）。 */
const TAIL_AWAY_THRESHOLD_PX = 120

export type PaperScroll = {
  readonly scrollHeight: number
  readonly scrollTop: number
  readonly clientHeight: number
}

/** 末尾から離れているか。`countWhenLeft` は離れた時点の行の件数。 */
export type TailLeave =
  | { readonly kind: "tail" }
  | { readonly kind: "above"; readonly countWhenLeft: number }

/** 読み手の居場所。`anchor` は位置を保つ目印。 */
export type ReaderPlace =
  | Extract<TailLeave, { readonly kind: "tail" }>
  | (Extract<TailLeave, { readonly kind: "above" }> & { readonly anchor: ReadingAnchor })

/** スクロールしたあと、末尾から離れているか。`previousTop` はその前の `scrollTop`、`count` は今の行の件数。 */
export function leaveAfterScroll(
  previous: TailLeave,
  previousTop: number,
  scroll: PaperScroll,
  count: number,
): TailLeave {
  if (!isAwayFromTail(scroll)) {
    return previous.kind === "tail" ? previous : { kind: "tail" }
  }
  // 滑らかな追従の途中も下端から離れているので、距離だけで離れたとみなすと追従が止まる。
  return previous.kind === "tail" && scroll.scrollTop < previousTop
    ? { kind: "above", countWhenLeft: count }
    : previous
}

/**
 * 下端から離れているか。
 * しきい値ははみ出しの半分で頭打ちにする。はみ出しの小さい中身でも、一番上へ送れば離れたとみなせる。
 */
export function isAwayFromTail(scroll: PaperScroll): boolean {
  const overflow = lastTopOf(scroll)
  return overflow - scroll.scrollTop > Math.min(TAIL_AWAY_THRESHOLD_PX, overflow / 2)
}

/** いちばん下まで送ったときの `scrollTop`。 */
export function lastTopOf(scroll: PaperScroll): number {
  return Math.max(scroll.scrollHeight - scroll.clientHeight, 0)
}
