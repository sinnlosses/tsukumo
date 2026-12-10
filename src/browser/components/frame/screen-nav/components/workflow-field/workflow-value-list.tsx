import type { ReactElement } from "react"

import type { ScreenNavWorkflowSettingReadonlyRow } from "../../hooks/use-workflow-setting.ts"
import styles from "./workflow-value-list.module.css"

export function WorkflowValueList(props: {
  readonly rows: readonly ScreenNavWorkflowSettingReadonlyRow[]
}): ReactElement {
  return (
    <dl className={styles["value-list"]}>
      {props.rows.map((row) => (
        <div key={row.key} className={styles["value-row"]}>
          <dt className={styles["value-name"]}>{row.label}</dt>
          <dd className={styles["value-body"]}>
            <span className={styles["value"]}>{row.current}</span>
            {row.description !== "" && (
              <span className={styles["value-description"]}>{row.description}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
