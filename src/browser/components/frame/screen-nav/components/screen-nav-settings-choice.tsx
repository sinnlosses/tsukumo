// 設定の面の、値とラベルの表から選ぶ口。区切りボタンかプルダウンかは `choiceControlOf` が決める。
// 区切りボタンの読み上げの名前は、プルダウンの `aria-label` と同じ `ariaLabel`。

import type { ReactElement } from "react"

import { RunSettingName } from "../../../../features/run-setting/run-setting-option.tsx"
import {
  RunSettingSelect,
  type RunSettingSelectOption,
} from "../../../../features/run-setting/run-setting-select.tsx"
import { SegmentedControl } from "../../../ui/segmented-control/segmented-control.tsx"
import { CHOICE_ROOM, CHOICE_SEGMENT_SIZE, choiceControlOf } from "../domain/choice-control.ts"

type ScreenNavSettingsChoiceProps = {
  readonly id: string
  readonly ariaLabel: string
  readonly heading: string
  readonly labels: readonly (readonly [string, string])[]
  readonly value: string
  readonly onChange: (value: string) => void
}

export function ScreenNavSettingsChoice(props: ScreenNavSettingsChoiceProps): ReactElement {
  const control = choiceControlOf(
    props.labels.map(([, label]) => label),
    CHOICE_ROOM.settings.px,
  )
  if (control === "segmented") {
    return (
      <SegmentedControl
        label={props.ariaLabel}
        size={CHOICE_SEGMENT_SIZE}
        value={props.value}
        items={props.labels.map(([value, label]) => ({ value, label }))}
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
        icon: undefined,
        row: <RunSettingName danger={false}>{label}</RunSettingName>,
      }))}
      disabled={false}
      danger={false}
      layout="list"
      mouth="field"
      title={undefined}
      dot="none"
      onChange={props.onChange}
    />
  )
}
