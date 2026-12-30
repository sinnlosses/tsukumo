// 読み手がメインビューの末尾を見ているか、上へ送って読んでいるか。

/** 下端からこれだけ離れたら、上へ送って読んでいるとみなす（px）。 */
const TAIL_AWAY_THRESHOLD_PX = 120

export type PaperScroll = {
  readonly scrollHeight: number
  readonly scrollTop: number
  readonly clientHeight: number
}

/** 読む面の上端の線が、最新のやり取りの依頼の上端より上（`above`）か、届いている（`reached`）か。 */
export type NewestRequestReach = "above" | "reached"

/** `countWhenLeft` は離れた時点の行の件数。 */
export type ReaderPlace =
  | { readonly kind: "tail" }
  | {
      readonly kind: "above"
      readonly countWhenLeft: number
      readonly newest: NewestRequestReach
    }

export type PaperNow = { readonly count: number; readonly newest: NewestRequestReach }

const AT_TAIL = { kind: "tail" } as const satisfies ReaderPlace

/** 書いているあいだにスクロールしたあとの居場所。`previousTop` はその前の `scrollTop`。 */
export function placeAfterScroll(
  previous: ReaderPlace,
  previousTop: number,
  scroll: PaperScroll,
  now: PaperNow,
): ReaderPlace {
  // 滑らかな追従の途中も下端から離れているので、距離だけで離れたとみなすと追従が止まる。
  return previous.kind === "tail" && scroll.scrollTop >= previousTop
    ? AT_TAIL
    : placeAtRest(previous, scroll, now)
}

/** 自分からは動かない場面での居場所。 */
export function placeAtRest(
  previous: ReaderPlace,
  scroll: PaperScroll,
  now: PaperNow,
): ReaderPlace {
  return isAwayFromTail(scroll) ? aboveFrom(previous, now) : AT_TAIL
}

/**
 * やり取りを開閉したあとの居場所。`isAwayFromTail` のしきい値は使わない。
 * 末尾から少しでも離れて追従を続けると、次に中身が増えたときに押した行が動く。
 */
export function placeAfterToggle(
  previous: ReaderPlace,
  scroll: PaperScroll,
  now: PaperNow,
): ReaderPlace {
  return lastTopOf(scroll) - scroll.scrollTop < 1 ? AT_TAIL : aboveFrom(previous, now)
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

function aboveFrom(previous: ReaderPlace, now: PaperNow): ReaderPlace {
  return {
    kind: "above",
    countWhenLeft: previous.kind === "above" ? previous.countWhenLeft : now.count,
    newest: now.newest,
  }
}
