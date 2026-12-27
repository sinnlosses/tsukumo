// 受付の欄の、登録が完了していない依頼の行の並び。処理中の行は押せず、失敗の行はやり直すか欄へ戻す。

import type { ReactElement } from "react"

import { Button } from "../../../components/ui/button/button.tsx"
import { Spinner } from "../../../components/ui/spinner/spinner.tsx"
import { StatusIcon } from "../../../components/ui/status-icon/status-icon.tsx"
import { useSession } from "../../../stores/session.ts"
import { useTaskIntake } from "../../../stores/task-intake.ts"
import type { TaskIntakeRow } from "../domain/task-intake-row.ts"
import { workplaceNameOf } from "../domain/task-intake-workplace.ts"
import { useTaskIntakeForm } from "../stores/task-intake-form.ts"
import styles from "./task-intake-row-list.module.css"

const OCCUPIED_TITLE = "入力中の文を送信するか削除すると戻せる"

export function TaskIntakeRowList(props: {
  readonly rows: readonly TaskIntakeRow[]
  /** 入力の欄が出ているか。出ていなければ、文を戻す先が無い。 */
  readonly canRestore: boolean
}): ReactElement {
  return (
    <ol className={styles["rows"]}>
      {props.rows.map((row) => (
        <Row
          key={`${row.kind === "lost" ? "lost" : "held"}-${row.request.id}`}
          row={row}
          canRestore={props.canRestore}
        />
      ))}
    </ol>
  )
}

function Row(props: { readonly row: TaskIntakeRow; readonly canRestore: boolean }): ReactElement {
  const { row } = props
  const { request } = row
  return (
    <li className={styles["row"]}>
      <span className={styles["mark"]}>
        {row.kind === "working" && <Spinner className="" />}
        {row.kind !== "working" && <StatusIcon status="ng" label="失敗" />}
      </span>
      <div className={styles["main"]}>
        <span className={styles["text"]} title={request.text}>
          {`「${request.text}」`}
        </span>
        {row.kind === "working" && (
          <span className={styles["meta"]}>
            <b>{workplaceNameOf(request.workplace)}</b> のドラフトにしている…
          </span>
        )}
        {row.kind !== "working" && (
          <>
            <span className={styles["meta"]}>{row.notice}</span>
            <FailureActions row={row} canRestore={props.canRestore} />
          </>
        )}
      </div>
    </li>
  )
}

function FailureActions(props: {
  readonly row: Exclude<TaskIntakeRow, { readonly kind: "working" }>
  readonly canRestore: boolean
}): ReactElement {
  const { row } = props
  const { id, text, workplace } = row.request
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const connected = useSession((session) => session.connection !== "closed")
  const occupied = useTaskIntakeForm((form) => form.text.trim() !== "" && form.text !== text)

  const restore = (): void => {
    const form = useTaskIntakeForm.getState()
    form.setText(text)
    form.choose(workplace)
    if (row.kind === "lost") {
      useTaskIntake.getState().dismissLost(id)
      return
    }
    void dispatchAwaited((client) => client.taskIntake.discard({ id }))
  }

  return (
    <span className={styles["actions"]}>
      {row.kind === "failed" && (
        <Button
          variant="secondary"
          size="label"
          pressed="none"
          disabled={!connected}
          disclosure={{ kind: "none" }}
          className={styles["action"] ?? ""}
          onClick={() => {
            void dispatchAwaited((client) => client.taskIntake.retry({ id }))
          }}
        >
          もう一度
        </Button>
      )}
      <Button
        variant="ghost"
        size="label"
        pressed="none"
        disabled={occupied || !props.canRestore}
        disclosure={{ kind: "none" }}
        {...(occupied && { title: OCCUPIED_TITLE })}
        className={styles["action"] ?? ""}
        onClick={restore}
      >
        欄へ戻す
      </Button>
    </span>
  )
}
