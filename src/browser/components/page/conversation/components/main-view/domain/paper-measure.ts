// メインビューの位置を決めるために、描いた面の寸法と行の番号を DOM から読む。

import { scrollerOf } from "../../../../../../utils/scroller.ts"
import { TURN_ATTRIBUTE, turnElementOf } from "../../../domain/turn-mark.ts"
import type { PaperStage } from "./position-move.ts"
import type { ReaderPlace } from "./reader-place.ts"
import type { ReadingBand } from "./reading-anchor.ts"
import { readingTurnIdOf } from "./reading-turn.ts"

/** 印刷の組みのあいだは読まない。紙でないやり取りは寸法が 0 になり、読んでいるやり取りが移る。 */
export function readingTurnIn(
  root: HTMLElement,
  input: {
    readonly chosenTurnId?: number
    readonly stage: PaperStage
    readonly reader: ReaderPlace["kind"]
    /** 画面が印刷の組みか。 */
    readonly printing: boolean
  },
): { readonly turnId: number; readonly folded: boolean } | undefined {
  if (input.printing) {
    return undefined
  }
  const turns = [...root.querySelectorAll<HTMLElement>(`[${TURN_ATTRIBUTE}]`)].map((element) => ({
    turnId: Number(element.getAttribute(TURN_ATTRIBUTE)),
    headGapPx: headGapOf(root, element),
  }))
  const turnId = readingTurnIdOf({ ...input, turns })
  return turnId === undefined
    ? undefined
    : { turnId, folded: turnElementOf(root, turnId)?.dataset["turnForm"] === "folded" }
}

/** ほかの画面を出しているあいだ、面は大きさを持たない。 */
export function isHiddenPaper(root: HTMLElement): boolean {
  return scrollerOf(root).clientHeight === 0
}

export function readingBandOf(root: HTMLElement): ReadingBand {
  const rect = scrollerOf(root).getBoundingClientRect()
  const turn = root.querySelector(`[${TURN_ATTRIBUTE}]`)
  const line = turn === null ? NaN : Number.parseFloat(getComputedStyle(turn).scrollMarginTop)
  return { top: rect.top + (Number.isFinite(line) ? line : 0), bottom: rect.bottom }
}

/**
 * 合わせる線から依頼の上端までの距離（px）。線より下なら正。
 * スクロール位置は丸められるので、上端へ移ったあとにも 1px 未満の差が残る。その差は 0 とみなす。
 */
export function headGapOf(root: HTMLElement, turn: HTMLElement): number {
  return Math.trunc(turn.getBoundingClientRect().top - readingBandOf(root).top)
}

export function turnIdAround(element: Element): { readonly turnId?: number } {
  const turnId = element.closest(`[${TURN_ATTRIBUTE}]`)?.getAttribute(TURN_ATTRIBUTE)
  return turnId === undefined || turnId === null ? {} : { turnId: Number(turnId) }
}
