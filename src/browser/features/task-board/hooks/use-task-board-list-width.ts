// タスクのモーダルの一覧と詳細の間の仕切り。左の一覧の幅をドラッグで変え、`localStorage` に保つ。
// ドラッグの間は描き直さず、2列の器へ直接 `--task-board-list-width` を書く。

import { useRef, useState, type CSSProperties, type RefCallback, type RefObject } from "react"

import type { LayoutResizerValue } from "../../../components/ui/layout-resizer/layout-resizer.tsx"
import { useResizeObservedRef } from "../../../hooks/use-observed-ref.ts"
import {
  loadTaskBoardListWidth,
  saveTaskBoardListWidth,
  taskBoardListWidthFromRatio,
  taskBoardListWidthRange,
} from "../domain/task-board-list-width.ts"

type TaskBoardListWidth = {
  /** 一覧と詳細を横に並べる器。仕切りのドラッグが比率の基準にし、ドラッグ中はここへ幅を書く。 */
  readonly columnsRef: RefObject<HTMLDivElement | null>
  /** 器の要素に付ける ref。`columnsRef` へ入れ、器の幅を測る。 */
  readonly observeColumns: RefCallback<HTMLDivElement>
  /** 一覧の今の幅と可動域。器を測る前は無い。 */
  readonly value?: LayoutResizerValue
  readonly style: CSSProperties
  readonly toValue: (ratio: number, rect: DOMRect) => number
  readonly onChange: (px: number) => void
  readonly onCommit: (px: number) => void
  /** ドラッグを取り消したとき、覚えた幅（無ければ CSS の既定）へ戻す。 */
  readonly onCancel: () => void
}

const LIST_WIDTH_VARIABLE = "--task-board-list-width"

export function useTaskBoardListWidth(): TaskBoardListWidth {
  const columnsRef = useRef<HTMLDivElement>(null)
  const [widthPx, setWidthPx] = useState(loadTaskBoardListWidth)
  const [containerWidthPx, setContainerWidthPx] = useState<number>()
  const observeSize = useResizeObservedRef<HTMLDivElement>(
    (element) => {
      setContainerWidthPx(element.clientWidth)
    },
    () => undefined,
  )

  return {
    columnsRef,
    observeColumns: (element) => {
      columnsRef.current = element
      return observeSize(element)
    },
    value:
      containerWidthPx === undefined
        ? undefined
        : taskBoardListWidthRange(containerWidthPx, widthPx),
    style: widthPx === undefined ? {} : { [LIST_WIDTH_VARIABLE]: `${String(widthPx)}px` },
    toValue: taskBoardListWidthFromRatio,
    onChange: (px) => {
      columnsRef.current?.style.setProperty(LIST_WIDTH_VARIABLE, `${String(px)}px`)
    },
    onCommit: (px) => {
      setWidthPx(px)
      saveTaskBoardListWidth(px)
    },
    onCancel: () => {
      const columns = columnsRef.current?.style
      if (widthPx === undefined) {
        columns?.removeProperty(LIST_WIDTH_VARIABLE)
      } else {
        columns?.setProperty(LIST_WIDTH_VARIABLE, `${String(widthPx)}px`)
      }
    },
  }
}
