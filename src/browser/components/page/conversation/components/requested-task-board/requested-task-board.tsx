// 開くよう頼まれたタスクのモーダル（`useTaskBoardRequest`）と、サイドバーの行から開くサイドシート（`useSideSheet`）。
//
// モーダルは、狭い画面ではサイドバーとメインビューの片方が隠れる（`display: none` の中の `<dialog>` は開いても見えない）ので、どちらの領域にも入れず会話の画面に直に置く。
// サイドシートは `<ConversationLayout>` の差し込み口 `sheet` に置く。
// 記憶の面の本文はタスクの本文と同じ描き手で描くので、ここで渡す。

import type { ReactElement } from "react"

import { AutoMemorySheet } from "../../../../../features/auto-memory/auto-memory-sheet.tsx"
import { TaskBody } from "../../../../../features/task-board/deferred-task-body.tsx"
import { TaskBoard } from "../../../../../features/task-board/task-board.tsx"
import { TaskSheet } from "../../../../../features/task-board/task-sheet.tsx"
import { useSession } from "../../../../../stores/session.ts"
import { useSideSheet } from "../../../../../stores/side-sheet.ts"
import { useTaskBoardRequest } from "../../../../../stores/task-board-request.ts"

export function RequestedTaskBoard(): ReactElement {
  const tasks = useSession((session) => session.state.tasks)
  const request = useTaskBoardRequest((state) => state.request)
  const close = useTaskBoardRequest((state) => state.close)
  return <TaskBoard tasks={tasks} request={request} onClose={close} />
}

/** `listModeAvailable` は、`RequestedTaskBoard` を置いている画面（仕事）か。 */
export function RequestedSideSheet(props: { readonly listModeAvailable: boolean }): ReactElement {
  const tasks = useSession((session) => session.state.tasks)
  const sheet = useSideSheet((state) => state.sheet)
  return (
    <>
      <TaskSheet tasks={tasks} sheet={sheet} listModeAvailable={props.listModeAvailable} />
      {sheet.kind === "memory" && <AutoMemorySheet sheet={sheet} Body={TaskBody} />}
    </>
  )
}
