// 格子の幅を見て、列の数を持つ。
// 最初の描画で全部が1列に積まれてから並び直すのを避けるため、描画の前に1度測る。

import { type RefCallback, useState } from "react"

import { useResizeObservedRef } from "../../../hooks/use-observed-ref.ts"
import { gridColumnCount } from "../domain/grid-column-count.ts"

/** 格子に付ける ref と、列の数。 */
export function useGridColumnCount(
  childCount: number,
  maxColumns: number,
): readonly [RefCallback<HTMLElement>, number] {
  const [columns, setColumns] = useState(1)
  const gridRef = useResizeObservedRef(
    (grid) => {
      setColumns(columnCountOf(grid, childCount, maxColumns))
    },
    () => {},
  )
  return [gridRef, columns]
}

function columnCountOf(grid: HTMLElement, childCount: number, maxColumns: number): number {
  const style = getComputedStyle(grid)
  return gridColumnCount({
    childCount,
    maxColumns,
    inlineSize:
      grid.clientWidth -
      (parseFloat(style.paddingLeft) || 0) -
      (parseFloat(style.paddingRight) || 0),
    fontSize: parseFloat(style.fontSize) || 16,
    gap: parseFloat(style.columnGap) || 0,
  })
}
