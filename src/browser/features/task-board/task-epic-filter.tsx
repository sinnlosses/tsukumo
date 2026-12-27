// サイドバーのタスク一覧を絞っているエピックの条件と、そのエピックを進める口。絞っているあいだだけ描く。

import { useState, type ReactElement } from "react"

import type { TaskEpic, TaskSummaryResult } from "../../../shared/repository/task-summary.ts"
import { Button } from "../../components/ui/button/button.tsx"
import { ArrowRightIcon, CloseIcon } from "../../components/ui/icon/icon.tsx"
import { Text } from "../../components/ui/text/text.tsx"
import { useTurnRunning } from "../../stores/session.ts"
import { startableEpicTaskIdsOf } from "./domain/task-epic.ts"
import styles from "./task-epic-filter.module.css"
import { TaskRunConfirm } from "./task-run-confirm.tsx"

export function TaskEpicFilter(props: {
  readonly epic: TaskEpic
  readonly tasks: TaskSummaryResult
  readonly onClear: () => void
}): ReactElement {
  const [confirming, setConfirming] = useState(false)
  const turnInProgress = useTurnRunning()
  const startable =
    props.tasks.kind === "known" ? startableEpicTaskIdsOf(props.tasks.items, props.epic.id) : []
  const progress =
    props.tasks.kind === "known"
      ? props.tasks.epics?.find((epic) => epic.id === props.epic.id)
      : undefined
  const refusal = turnInProgress
    ? "いまターンが動いているので頼めない"
    : startable.length === 0
      ? "着手できるタスクが無い"
      : ""

  return (
    <div className={styles["task-epic-filter"]}>
      <div className={styles["task-epic-condition"]}>
        <div className={styles["task-epic-line"]}>
          <Text
            element="span"
            size="label"
            tone="inherit"
            weight="semibold"
            className={styles["task-epic-title"]}
          >
            {props.epic.title}
          </Text>
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            ariaLabel="エピックの絞り込みを外す"
            title="エピックの絞り込みを外す"
            className={styles["task-epic-clear"]}
            onClick={props.onClear}
          >
            <CloseIcon />
          </Button>
        </div>
        <div className={styles["task-epic-line"]}>
          <Text
            element="span"
            size="label"
            tone="ink-quiet"
            weight="inherit"
            className={styles["task-epic-progress"]}
          >
            {progress !== undefined &&
              `${String(progress.childCount)}件中${String(progress.doneCount)}件が済み`}
          </Text>
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={refusal !== ""}
            ariaLabel="このエピックを進める"
            disclosure={{ kind: "dialog" }}
            title={refusal === "" ? "このエピックを進める" : refusal}
            className={styles["task-epic-run"]}
            onClick={() => {
              setConfirming(true)
            }}
          >
            進める
            <ArrowRightIcon />
          </Button>
        </div>
      </div>
      {confirming && (
        <TaskRunConfirm
          target={{ kind: "epic", epic: props.epic }}
          onClose={() => {
            setConfirming(false)
          }}
        />
      )}
    </div>
  )
}
