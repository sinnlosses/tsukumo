// 格子の幅を見て、列の数を持つ。
// 最初の描画で全部が1列に積まれてから並び直すのを避けるため、描画の前に1度測る。

import { type RefObject, useState } from "react"

import { useBeforePaintSync } from "../../../hooks/use-before-paint-sync.ts"
import { gridColumnCount } from "../domain/grid-column-count.ts"

export function useGridColumnCount(
  gridRef: RefObject<HTMLElement | null>,
  childCount: number,
  maxColumns: number,
): number {
  const [columns, setColumns] = useState(1)
  useBeforePaintSync(() => {
    const grid = gridRef.current
    if (grid === null) {
      return
    }
    const measure = () => {
      setColumns(columnCountOf(grid, childCount, maxColumns))
    }
    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(grid)
    return () => {
      resize.disconnect()
    }
  }, [gridRef, childCount, maxColumns])
  return columns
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
