import type { ReactElement } from "react"

import { Text } from "../../../../ui/text/text.tsx"
import type { ScreenNavWorkflowSettingFoldedRow } from "../../hooks/use-workflow-setting.ts"
import { ScreenNavSettingsRowFrame } from "../screen-nav-settings-row-frame.tsx"
import { WorkflowFieldNotice } from "./workflow-field-notice.tsx"
import sharedStyles from "./workflow-field.module.css"
import styles from "./workflow-folded-field.module.css"

export function WorkflowFoldedField(props: {
  readonly row: ScreenNavWorkflowSettingFoldedRow
}): ReactElement {
  const { row } = props
  return (
    <ScreenNavSettingsRowFrame
      label={row.label}
      description={row.description}
      marked={false}
      reset={{ kind: "none" }}
    >
      <div className={sharedStyles["field-control"]}>
        <Text
          element="p"
          size="inherit"
          tone="ink-soft"
          weight="inherit"
          className={styles["folded-line"]}
        >
          {row.summary}
        </Text>
        {row.changed && (
          <Text
            element="p"
            size="label"
            tone="state-warn"
            weight="inherit"
            className={styles["folded-line"]}
          >
            <span aria-hidden="true">● </span>変えた
          </Text>
        )}
        <Text
          element="p"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["folded-line"]}
        >
          {row.condition}
        </Text>
        <WorkflowFieldNotice row={row} />
      </div>
    </ScreenNavSettingsRowFrame>
  )
}
