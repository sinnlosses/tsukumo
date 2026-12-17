// 行数を切った字が実際に省略されているか(隠れた続きがあるか)を測る。横にあふれるか縦にあふれるかのどちらか。大きさが変わるたびに測り直す。
// あわせて、器の中の押せる札(role=button)のうち下端の外に隠れたものを除いた数(visibleChips)も測る。札は文の順に並ぶので、先頭からの数で足りる。

import { useState, type RefCallback } from "react"

import { useResizeObservedRef } from "../../../../../../hooks/use-observed-ref.ts"

export function useClamped<Element extends HTMLElement>(
  chipCount: number,
): {
  readonly ref: RefCallback<Element>
  readonly clamped: boolean
  readonly visibleChips: number
} {
  const [clamped, setClamped] = useState(false)
  const [visibleChips, setVisibleChips] = useState(chipCount)
  const ref = useResizeObservedRef<Element>(
    (element) => {
      const isClamped =
        element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight
      setClamped(isClamped)
      if (!isClamped) {
        setVisibleChips(chipCount)
        return
      }
      const bottom = element.getBoundingClientRect().bottom
      const hiddenFrom = [...element.querySelectorAll('[role="button"]')].findIndex(
        (chip) => chip.getBoundingClientRect().top >= bottom,
      )
      setVisibleChips(hiddenFrom === -1 ? chipCount : hiddenFrom)
    },
    () => {},
  )
  return { ref, clamped, visibleChips }
}
