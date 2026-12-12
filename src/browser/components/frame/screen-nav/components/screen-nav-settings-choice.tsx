// 設定の面の、値とラベルの表から選ぶ口。区切りボタンかプルダウンかは `choiceControlOf` が決める。
// 区切りボタンの読み上げの名前は、プルダウンの `aria-label` と同じ `ariaLabel`。
// 選んだ選択肢の説明は、どちらの口でも下に1行足す。

import type { ReactElement } from "react"

import { RunSettingName } from "../../../../features/run-setting/run-setting-option.tsx"
import {
  RunSettingSelect,
  type RunSettingSelectOption,
} from "../../../../features/run-setting/run-setting-select.tsx"
import { SegmentedControl } from "../../../ui/segmented-control/segmented-control.tsx"
import { Text } from "../../../ui/text/text.tsx"
import { CHOICE_ROOM, CHOICE_SEGMENT_SIZE, choiceControlOf } from "../domain/choice-control.ts"
import styles from "./screen-nav-settings.module.css"

type ScreenNavSettingsChoiceProps = {
  readonly id: string
  readonly ariaLabel: string
  readonly heading: string
  readonly labels: readonly (readonly [string, string])[]
  readonly value: string
  readonly onChange: (value: string) => void
  /** 口が使える幅。無ければ `CHOICE_ROOM.settings`。 */
  readonly room?: number
  readonly disabled?: boolean
  readonly selectedDescription?: string
}

export function ScreenNavSettingsChoice(props: ScreenNavSettingsChoiceProps): ReactElement {
  const { selectedDescription = "" } = props
  const control = <ChoiceControl {...props} />
  if (selectedDescription === "") {
    return control
  }
  return (
    <div className={styles["screen-nav-settings-choice"]}>
      {control}
      <Text
        element="p"
        size="label"
        tone="ink-quiet"
        weight="inherit"
        className={styles["screen-nav-settings-description"]}
      >
        {selectedDescription}
      </Text>
    </div>
  )
}

function ChoiceControl(props: ScreenNavSettingsChoiceProps): ReactElement {
  const { room = CHOICE_ROOM.settings.px, disabled = false } = props
  const control = choiceControlOf(
    props.labels.map(([, label]) => label),
    room,
  )
  if (control === "segmented") {
    return (
      <SegmentedControl
        label={props.ariaLabel}
        size={CHOICE_SEGMENT_SIZE}
        value={props.value}
        items={props.labels.map(([value, label]) => ({ value, label }))}
        disabled={disabled}
        onChange={props.onChange}
      />
    )
  }
  return (
    <RunSettingSelect
      id={props.id}
      ariaLabel={props.ariaLabel}
      heading={props.heading}
      value={props.value}
      options={props.labels.map(([value, label]): RunSettingSelectOption => ({
        value,
        disabled: false,
        label,
        icon: undefined,
        row: <RunSettingName danger={false}>{label}</RunSettingName>,
      }))}
      disabled={disabled}
      danger={false}
      layout="list"
      mouth="field"
      title={undefined}
      dot="none"
      onChange={props.onChange}
    />
  )
}
