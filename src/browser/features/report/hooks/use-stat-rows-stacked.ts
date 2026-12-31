// 数のカードの並びを測り、前の値と後の値を全部のカードで2行にするかを持つ。
// 測る幅（字の幅とカードの内幅）は2行にしても変わらないので、判定は行き来しない。

import { type RefCallback, useState } from "react"

import { useResizeObservedRef } from "../../../hooks/use-observed-ref.ts"
import { statRowsStacked } from "../domain/stat-layout.ts"

/** 並びに付ける ref と、2行にするか。前の値の要素は `data-stat-before` で指す。 */
export function useStatRowsStacked(): readonly [RefCallback<HTMLElement>, boolean] {
  const [stacked, setStacked] = useState(false)
  const cardsRef = useResizeObservedRef(
    (cards) => {
      setStacked(statRowsStacked(measuredRows(cards)))
    },
    () => {},
  )
  return [cardsRef, stacked]
}

function measuredRows(cards: HTMLElement): Parameters<typeof statRowsStacked>[0] {
  return [...cards.querySelectorAll("[data-stat-before]")].flatMap((before) => {
    const row = before.parentElement
    const card = row?.parentElement
    if (!row || !card) {
      return []
    }
    const style = getComputedStyle(card)
    return [
      {
        needed: [...row.children].reduce((sum, child) => sum + outerWidthOf(child), 0),
        available: card.clientWidth - pixelsOf(style.paddingLeft) - pixelsOf(style.paddingRight),
      },
    ]
  })
}

/** 演出の拡大・縮小に左右されないよう、矩形でなく計算値から取る。 */
function outerWidthOf(element: Element): number {
  const style = getComputedStyle(element)
  return pixelsOf(style.width) + pixelsOf(style.marginLeft) + pixelsOf(style.marginRight)
}

function pixelsOf(value: string): number {
  return parseFloat(value) || 0
}
