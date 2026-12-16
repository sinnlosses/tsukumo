import type { ReactElement } from "react"

import { CHOICE_ROOM } from "../../domain/choice-control.ts"
import { unknownValueLabel } from "../../domain/workflow-setting-row.ts"
import type { ScreenNavWorkflowSettingChoiceRow } from "../../hooks/use-workflow-setting.ts"
import { ScreenNavSettingsChoice } from "../screen-nav-settings-choice.tsx"
import { ScreenNavSettingsRowFrame } from "../screen-nav-settings-row-frame.tsx"
import { WorkflowFieldNotice } from "./workflow-field-notice.tsx"
import styles from "./workflow-field.module.css"

const UNKNOWN_VALUE_DESCRIPTION = "選択肢に無い値。選び直すとその値は上書きされる"

export function WorkflowChoiceField(props: {
  readonly row: ScreenNavWorkflowSettingChoiceRow
  readonly busy: boolean
}): ReactElement {
  const { row, busy } = props
  const selected = row.options.find((option) => option.selected)
  const labels = row.options.map((option): readonly [string, string] => [
    option.value,
    option.label,
  ])
  const { unknown } = row
  return (
    <ScreenNavSettingsRowFrame
      label={row.label}
      description={row.description}
      marked={false}
      reset={{ kind: "none" }}
    >
      <div className={styles["field-control"]}>
        <ScreenNavSettingsChoice
          id={`workflow-setting-${row.key}`}
          ariaLabel={row.label}
          heading={row.label}
          labels={
            unknown === undefined ? labels : [[unknown, unknownValueLabel(unknown)], ...labels]
          }
          value={unknown ?? selected?.value ?? ""}
          room={CHOICE_ROOM.workflow.px}
          disabled={busy}
          selectedDescription={
            unknown === undefined ? (selected?.description ?? "") : UNKNOWN_VALUE_DESCRIPTION
          }
          onChange={row.onSelect}
        />
        <WorkflowFieldNotice row={row} />
      </div>
    </ScreenNavSettingsRowFrame>
  )
}
