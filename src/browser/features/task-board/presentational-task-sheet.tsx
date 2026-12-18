// サイドシートのタスクの面の器だけ。フックも算出も持たず、受け取った値と呼び先をそのまま置く。
//
// 枠（前後・閉じる口の帯と中身の器）は `SideSheetFrame` で、中身は詳細（内側で転がる）、下端は操作の帯。
// 詳細はタスクごとに作り直す（前のタスクで転がした位置を持ち越さない）。
// 確認（`TaskRunConfirm`）はモーダルの `<dialog>` で最上位の層に出るので、サイドシートの上に重なる。
// サイドシートが閉じていても確認が開いていれば、確認だけを描く。

import type { ReactElement } from "react"

import { Button } from "../../components/ui/button/button.tsx"
import { MaximizeIcon } from "../../components/ui/icon/icon.tsx"
import { SideSheetFrame } from "../../components/ui/side-sheet-frame/side-sheet-frame.tsx"
import { TaskBoardAction } from "./components/task-board-action.tsx"
import { TaskDetail } from "./components/task-detail.tsx"
import styles from "./components/task-sheet.module.css"
import { TASK_SHEET_DOM_ID } from "./domain/task-row-dom-id.ts"
import type { TaskSheetView } from "./hooks/use-task-sheet-view.ts"
import { TaskRunConfirm } from "./task-run-confirm.tsx"

const TITLE_ID = "task-sheet-title"

export function PresentationalTaskSheet(props: {
  readonly view: TaskSheetView
}): ReactElement | undefined {
  const { view } = props
  if (view.kind === "closed") {
    if (view.confirm.kind === "closed") {
      return undefined
    }
    return <TaskRunConfirm target={view.confirm.target} onClose={view.onConfirmClose} />
  }
  const { selection, asideRef } = view
  return (
    <SideSheetFrame
      domId={TASK_SHEET_DOM_ID}
      titleId={TITLE_ID}
      asideRef={asideRef}
      onKeyDown={view.onKeyDown}
      tabOut={view.tabOut}
      step={{
        previousLabel: "前のタスク",
        nextLabel: "次のタスク",
        canPrevious: view.canStep.previous,
        canNext: view.canStep.next,
        onStep: view.onStep,
      }}
      tools={
        view.listMode.kind === "some" && (
          <Button
            variant="ghost"
            size="action"
            pressed="none"
            disabled={false}
            ariaLabel="一覧モードで開く"
            disclosure={{ kind: "dialog" }}
            title="一覧モードで開く"
            className={styles["task-sheet-tool"]}
            onClick={view.listMode.onOpen}
          >
            <MaximizeIcon />
          </Button>
        )
      }
      onClose={view.onClose}
      footer={
        <>
          <TaskBoardAction lead={false} opener={selection.opener} run={selection.run} />
          {view.confirm.kind === "open" && (
            <TaskRunConfirm target={view.confirm.target} onClose={view.onConfirmClose} />
          )}
        </>
      }
    >
      <TaskDetail
        key={selection.detail.id}
        detail={selection.detail}
        titleId={TITLE_ID}
        breadcrumb={selection.breadcrumb}
        knownIds={view.knownIds}
        onJump={selection.onJump}
        onCopy={selection.onCopy}
      />
    </SideSheetFrame>
  )
}
