import type { ReactElement } from "react"

import { Text } from "../../../../ui/text/text.tsx"
import type { DiaryBookTaskList } from "../../hooks/use-diary-book.ts"
import styles from "./diary-book.module.css"

/** `folded` は欄のある日の「ほかに終えたこと」で、題を一段小さい字に畳む。 */
type TaskListingTone = "plain" | "folded"

export function TaskListing(props: {
  readonly tasks: DiaryBookTaskList
  readonly heading: string
  readonly tone: TaskListingTone
}): ReactElement {
  const { tasks } = props
  return (
    <div className={styles["diary-book-tasks"]} data-tone={props.tone}>
      <Text
        element="p"
        size="secondary"
        tone="ink-quiet"
        weight="inherit"
        className={styles["diary-book-tasks-heading"]}
      >
        {props.heading}
      </Text>
      <ul className={styles["diary-book-task-list"]}>
        {tasks.items.map((task) => (
          <li key={task.id} className={styles["diary-book-task-row"]}>
            <Text
              element="span"
              size="label"
              tone="ink-quiet"
              weight="inherit"
              className={styles["diary-book-task-id"]}
            >
              {task.id}
            </Text>
            <Text
              element="span"
              size={props.tone === "folded" ? "label" : "secondary"}
              tone={props.tone === "folded" ? "ink-quiet" : "ink"}
              weight="inherit"
              className={styles["diary-book-task-summary"]}
            >
              {task.summary}
            </Text>
          </li>
        ))}
      </ul>
      {tasks.moreCount > 0 && (
        <Text
          element="p"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["diary-book-tasks-footer"]}
        >
          {`ほか ${String(tasks.moreCount)} 件`}
        </Text>
      )}
    </div>
  )
}
