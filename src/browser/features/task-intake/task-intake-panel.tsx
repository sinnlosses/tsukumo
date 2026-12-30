// 受付の欄。あとでやる依頼を、作業先のドラフトにする。閉じているあいだは見出しと件数の1行。
// 配置と文言の正典は `docs/architecture/screen-design/task-intake.md`。

import type { ReactElement } from "react"

import { Collapsible } from "../../components/ui/collapsible/collapsible.tsx"
import { InboxIcon } from "../../components/ui/icon/icon.tsx"
import { StatusIcon } from "../../components/ui/status-icon/status-icon.tsx"
import { useTaskIntake } from "../../stores/task-intake.ts"
import { TaskIntakeForm } from "./components/task-intake-form.tsx"
import { TaskIntakeRowList } from "./components/task-intake-row-list.tsx"
import { taskIntakeCountsOf, taskIntakeRowsOf } from "./domain/task-intake-row.ts"
import styles from "./task-intake-panel.module.css"

/** 受付の状態が届くまでは何も出さない（受付を知らない版のサーバでは届かない）。 */
export function TaskIntakePanel(): ReactElement {
  const intake = useTaskIntake((state) => state.intake)
  const lost = useTaskIntake((state) => state.lost)
  if (intake === undefined) {
    return <></>
  }
  const rows = taskIntakeRowsOf(intake.requests, lost)
  const { working, failed } = taskIntakeCountsOf(rows)
  const usable = intake.workplaces.length > 0
  return (
    <section className={styles["task-intake"]} aria-label="受付">
      <Collapsible
        defaultOpen={false}
        textSize="label"
        chevron="end-up"
        trigger={
          <span className={styles["summary"]}>
            <b className={styles["title"]}>
              <InboxIcon />
              受付
            </b>
            {working > 0 && <span className={styles["count"]}>{`処理中 ${String(working)}`}</span>}
            {failed > 0 && (
              <span className={styles["failed"]}>
                <StatusIcon status="ng" label="失敗" />
                {String(failed)}
              </span>
            )}
          </span>
        }
      >
        <div className={styles["body"]}>
          {usable && (
            <span className={styles["description"]}>あとでやる依頼を、作業先のドラフトにする</span>
          )}
          {rows.length > 0 && <TaskIntakeRowList rows={rows} canRestore={usable} />}
          {usable && <TaskIntakeForm workplaces={intake.workplaces} />}
          {!usable && (
            <p className={styles["unusable"]}>
              タスクの保存先（Beads）を持つ作業先が無いので、受付を使えない
            </p>
          )}
        </div>
      </Collapsible>
    </section>
  )
}
