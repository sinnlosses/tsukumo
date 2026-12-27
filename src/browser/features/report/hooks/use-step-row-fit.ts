// 段の帯を置く器の幅を見て、段が横1列に収まるかを持つ。
// 横の並びが畳まれた帯を描かないように、描画の前に1度測る。

import { type RefCallback, useState } from "react"

import { useResizeObservedRef } from "../../../hooks/use-observed-ref.ts"

/** Astryx の横の `Stepper` が名前と状態を畳む、1段あたりの幅の下限（`minimumStepWidth` の既定）。 */
const MINIMUM_STEP_WIDTH = 112

/** 器に付ける ref と、段が収まるか。器の幅がまだ測れない（0）あいだは、収まるとする。 */
export function useStepRowFit(stepCount: number): readonly [RefCallback<HTMLElement>, boolean] {
  const [fits, setFits] = useState(true)
  const rowRef = useResizeObservedRef(
    (row) => {
      setFits(row.clientWidth === 0 || row.clientWidth >= stepCount * MINIMUM_STEP_WIDTH)
    },
    () => {},
  )
  return [rowRef, fits]
}
