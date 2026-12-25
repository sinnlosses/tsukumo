// 段の帯を置く器の幅を見て、段が横1列に収まるかを持つ。
// 横の並びが畳まれた帯を描かないように、描画の前に1度測る。

import { type RefObject, useState } from "react"

import { useBeforePaintSync } from "../../../hooks/use-before-paint-sync.ts"

/** Astryx の横の `Stepper` が名前と状態を畳む、1段あたりの幅の下限（`minimumStepWidth` の既定）。 */
const MINIMUM_STEP_WIDTH = 112

/** 器の幅がまだ測れない（0）あいだは、収まるとする。 */
export function useStepRowFit(rowRef: RefObject<HTMLElement | null>, stepCount: number): boolean {
  const [fits, setFits] = useState(true)
  useBeforePaintSync(() => {
    const row = rowRef.current
    if (row === null) {
      return
    }
    const measure = () => {
      setFits(row.clientWidth === 0 || row.clientWidth >= stepCount * MINIMUM_STEP_WIDTH)
    }
    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(row)
    return () => {
      resize.disconnect()
    }
  }, [rowRef, stepCount])
  return fits
}
