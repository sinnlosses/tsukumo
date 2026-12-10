import clsx from "clsx"
import type { ReactElement } from "react"

import { TextField } from "../../../../ui/text-field/text-field.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import type { ScreenNavWorkflowSettingCommandRow } from "../../hooks/use-workflow-setting.ts"
import { ScreenNavSettingsRowFrame } from "../screen-nav-settings-row-frame.tsx"
import styles from "./workflow-command-field.module.css"
import { WorkflowFieldNotice } from "./workflow-field-notice.tsx"
import sharedStyles from "./workflow-field.module.css"

export function WorkflowCommandField(props: {
  readonly row: ScreenNavWorkflowSettingCommandRow
  readonly busy: boolean
}): ReactElement {
  const { row, busy } = props
  const inputId = `workflow-setting-${row.key}`
  return (
    <ScreenNavSettingsRowFrame
      label={row.label}
      labelFor={inputId}
      description={row.description}
      marked={false}
      reset={{ kind: "none" }}
    >
      <div
        className={clsx(
          sharedStyles["field-control"],
          row.draftState.kind === "off" && styles["command-off"],
        )}
      >
        <TextField
          element="input"
          id={inputId}
          className={styles["command-input"]}
          value={row.text}
          disabled={busy}
          onChange={row.onChange}
        />
        {row.draftState.kind === "empty" && (
          <Text
            element="p"
            size="label"
            tone="ink-quiet"
            weight="inherit"
            className={styles["command-hint"]}
          >
            {row.draftState.hint}
          </Text>
        )}
        <WorkflowFieldNotice row={row} />
      </div>
    </ScreenNavSettingsRowFrame>
  )
}
