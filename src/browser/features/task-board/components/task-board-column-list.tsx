// タスクのモーダルの2列（左に一覧・右に詳細）と、その間の仕切り。
// 仕切りの ref と幅はここで持つ（ref を props の入れ物越しに描画中に読むと lint の `react(refs)` が落ちる）。

import type { ReactElement, ReactNode } from "react"

import { LayoutResizer } from "../../../components/ui/layout-resizer/layout-resizer.tsx"
import { useTaskBoardListWidth } from "../hooks/use-task-board-list-width.ts"
import taskBoardStyles from "../task-board.module.css"

type TaskBoardColumnsProps = {
  readonly list: ReactNode
  readonly detail: ReactNode
}

/** 仕切りにフォーカスがあるときの ←→ 1回ぶんの幅。 */
const KEYBOARD_STEP_PX = 24

export function TaskBoardColumns(props: TaskBoardColumnsProps): ReactElement {
  const { columnsRef, observeColumns, value, style, toValue, onChange, onCommit, onCancel } =
    useTaskBoardListWidth()
  return (
    <div ref={observeColumns} className={taskBoardStyles["task-board-columns"]} style={style}>
      <div className={taskBoardStyles["task-board-list-column"]}>{props.list}</div>
      <LayoutResizer
        orientation="vertical"
        containerRef={columnsRef}
        ariaLabel="一覧と詳細の仕切り"
        resizes="before"
        toValue={toValue}
        onChange={onChange}
        onCommit={onCommit}
        onCancel={onCancel}
        keyboardStepPx={KEYBOARD_STEP_PX}
        value={value}
        className=""
      />
      <div className={taskBoardStyles["task-board-detail-column"]}>{props.detail}</div>
    </div>
  )
}
