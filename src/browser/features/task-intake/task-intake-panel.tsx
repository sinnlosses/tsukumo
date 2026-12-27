// 受付の欄。あとでやる依頼を、作業先のドラフトにする。
// 配置と文言の正典は `docs/architecture/screen-design/task-intake.md`。

import type { ReactElement } from "react"

import { InboxIcon } from "../../components/ui/icon/icon.tsx"
import { useTaskIntake } from "../../stores/task-intake.ts"
import { TaskIntakeForm } from "./components/task-intake-form.tsx"
import { TaskIntakeRowList } from "./components/task-intake-row-list.tsx"
import { taskIntakeRowsOf } from "./domain/task-intake-row.ts"
import styles from "./task-intake-panel.module.css"

/** 受付の状態が届くまでは何も出さない（受付を知らない版のサーバでは届かない）。 */
export function TaskIntakePanel(): ReactElement {
  const intake = useTaskIntake((state) => state.intake)
  const lost = useTaskIntake((state) => state.lost)
  if (intake === undefined) {
    return <></>
  }
  const rows = taskIntakeRowsOf(intake.requests, lost)
  const usable = intake.workplaces.length > 0
  return (
    <section className={styles["task-intake"]} aria-label="受付">
      <div className={styles["head"]}>
        <b className={styles["title"]}>
          <InboxIcon />
          受付
        </b>
        {usable && (
          <span className={styles["description"]}>あとでやる依頼を、作業先のドラフトにする</span>
        )}
      </div>
      {rows.length > 0 && <TaskIntakeRowList rows={rows} canRestore={usable} />}
      {usable && <TaskIntakeForm workplaces={intake.workplaces} />}
      {!usable && (
        <p className={styles["unusable"]}>
          タスクの保存先（Beads）を持つ作業先が無いので、受付を使えない
        </p>
      )}
    </section>
  )
}
