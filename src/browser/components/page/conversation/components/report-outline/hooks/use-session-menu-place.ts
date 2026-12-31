// 題を押した一覧の位置と大きさ。カードの上端にそろえてカードの右に置き、ビューポートに収める。

import { useState, type RefObject } from "react"

import { useBeforePaintSync } from "../../../../../../hooks/use-before-paint-sync.ts"
import { useEventListener } from "../../../../../../hooks/use-event-listener.ts"

/** 一覧をカードから離す幅。 */
const CARD_GAP = 8
/** 一覧とビューポートの端の間に残す幅。 */
const EDGE_GAP = 16
const MAX_WIDTH = 468
const MAX_HEIGHT = 600

/** 左上（ビューポートの座標）・幅・高さの上限。 */
type SessionMenuPlace = {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly maxHeight: number
}

const START_PLACE = {
  left: 0,
  top: 0,
  width: 0,
  maxHeight: 0,
} as const satisfies SessionMenuPlace

/** `titleRef` は、カード（`<nav>`）の中の題のボタン。 */
export function useSessionMenuPlace(
  open: boolean,
  titleRef: RefObject<HTMLElement | null>,
): SessionMenuPlace {
  const [place, setPlace] = useState<SessionMenuPlace>(START_PLACE)

  useBeforePaintSync(() => {
    if (open) {
      setPlace(placeBesideCard(titleRef.current))
    }
  }, [open, titleRef])

  useEventListener(
    window,
    "resize",
    () => {
      setPlace(placeBesideCard(titleRef.current))
    },
    { enabled: open },
  )

  return place
}

function placeBesideCard(title: HTMLElement | null): SessionMenuPlace {
  const card = title?.closest("nav")
  if (card === null || card === undefined) {
    return START_PLACE
  }
  const rect = card.getBoundingClientRect()
  const left = rect.right + CARD_GAP
  return {
    left,
    top: rect.top,
    width: Math.min(MAX_WIDTH, window.innerWidth - EDGE_GAP - left),
    maxHeight: Math.min(MAX_HEIGHT, window.innerHeight - EDGE_GAP - rect.top),
  }
}
