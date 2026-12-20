// 設定の面のうち、新しいセッション・演出・タスクの実行の中身。面の表は `FACES`。
// id は `useId()` でこの器ごとに振る。
// 選択の行の名前は `<label for>` にしない。名前に触れると、ブラウザが選択の口にも :hover を付けて光らせるため。
// 選択の口の名前は `ariaLabel` が持つ。

import { useId, type ReactElement } from "react"

import { BACKGROUND_MODEL_ROLES } from "../../../../../shared/session/background-model.ts"
import { SESSION_DEFAULT_PERMISSION_MODES } from "../../../../../shared/session/session-default.ts"
import { EFFORT_PLACEHOLDER_VALUE } from "../../../../domain/effort-label.ts"
import { REVEAL_SPEED_LABELS } from "../../../../domain/reveal-speed.ts"
import { prefersReducedMotion } from "../../../../domain/reveal/reduced-motion.ts"
import { SETTING_GROUP_HEADING, settingEntryLabel } from "../../../../domain/setting-entry.ts"
import {
  RunSettingName,
  effortSelectOptions,
  modelSelectOptions,
  permissionModeSelectOptions,
} from "../../../../features/run-setting/run-setting-option.tsx"
import {
  RunSettingSelect,
  type RunSettingSelectOption,
} from "../../../../features/run-setting/run-setting-select.tsx"
import { MOTION_PREFERENCE_LABELS } from "../domain/motion-preference.ts"
import {
  FIGURE_PREFERENCE_LABELS,
  PROGRESS_NUDGE_LABELS,
  REPORT_BODY_FORM_LABELS,
  WAITING_LINE_LABELS,
} from "../domain/setting-label.ts"
import { useLaunchSkillOptions } from "../hooks/use-launch-skill-setting.ts"
import type { ScreenNavSettings } from "../hooks/use-settings.ts"
import { ScreenNavSettingsChoice } from "./screen-nav-settings-choice.tsx"
import { ScreenNavSettingsGroup } from "./screen-nav-settings-group.tsx"
import { ScreenNavSettingsRevealSample } from "./screen-nav-settings-reveal-sample.tsx"
import { ScreenNavSettingsRow } from "./screen-nav-settings-row.tsx"

export type ScreenNavSettingsProps = {
  readonly settings: ScreenNavSettings
}

/** 新しいセッションの面（見出しなし）。下に裏方のモデルの群を並べる。 */
export function ScreenNavSettingsSessionDefaultFace(props: ScreenNavSettingsProps): ReactElement {
  const { settings } = props
  const fieldId = useId()

  return (
    <>
      <ScreenNavSettingsRow itemKey="model" item={settings.items.model}>
        <RunSettingSelect
          id={`${fieldId}-default-model`}
          ariaLabel="新しいセッションの既定のモデル"
          heading="モデル"
          value={settings.sessionDefault.model}
          options={modelSelectOptions(settings.sessionDefault.modelEffortSupport)}
          disabled={false}
          danger={false}
          layout="list"
          mouth="field"
          title={undefined}
          dot="none"
          onChange={settings.sessionDefault.onChangeModel}
        />
      </ScreenNavSettingsRow>
      <ScreenNavSettingsRow itemKey="effort" item={settings.items.effort}>
        <RunSettingSelect
          id={`${fieldId}-default-effort`}
          ariaLabel="新しいセッションの既定の effort"
          heading="effort"
          value={
            settings.sessionDefault.effort.kind === "known"
              ? settings.sessionDefault.effort.value
              : EFFORT_PLACEHOLDER_VALUE
          }
          options={effortSelectOptions(settings.sessionDefault.effort)}
          disabled={settings.sessionDefault.effort.kind !== "known"}
          danger={false}
          layout="row"
          mouth="field"
          title={
            settings.sessionDefault.effort.kind === "known"
              ? undefined
              : settings.sessionDefault.effort.reason
          }
          dot="none"
          onChange={settings.sessionDefault.onChangeEffort}
        />
      </ScreenNavSettingsRow>
      <ScreenNavSettingsRow itemKey="permissionMode" item={settings.items.permissionMode}>
        <RunSettingSelect
          id={`${fieldId}-default-permission-mode`}
          ariaLabel="新しいセッションの既定の許可モード"
          heading="許可モード"
          value={settings.sessionDefault.permissionMode}
          options={permissionModeSelectOptions(SESSION_DEFAULT_PERMISSION_MODES)}
          disabled={false}
          danger={false}
          layout="list"
          mouth="field"
          title={undefined}
          dot="none"
          onChange={settings.sessionDefault.onChangePermissionMode}
        />
      </ScreenNavSettingsRow>
      <ScreenNavSettingsRow itemKey="figurePreference" item={settings.items.figurePreference}>
        <ScreenNavSettingsChoice
          id={`${fieldId}-default-figure-preference`}
          ariaLabel="新しいセッションの図の既定"
          heading="図の既定"
          labels={FIGURE_PREFERENCE_LABELS}
          value={settings.sessionDefault.figurePreference}
          onChange={settings.sessionDefault.onChangeFigurePreference}
        />
      </ScreenNavSettingsRow>
      <ScreenNavSettingsRow itemKey="reportBodyForm" item={settings.items.reportBodyForm}>
        <ScreenNavSettingsChoice
          id={`${fieldId}-default-report-body-form`}
          ariaLabel="新しいセッションの本文の組み方"
          heading="本文の組み方"
          labels={REPORT_BODY_FORM_LABELS}
          value={settings.sessionDefault.reportBodyForm}
          onChange={settings.sessionDefault.onChangeReportBodyForm}
        />
      </ScreenNavSettingsRow>
      <ScreenNavSettingsGroup {...SETTING_GROUP_HEADING["background-model"]}>
        {BACKGROUND_MODEL_ROLES.map((role) => {
          const label = settingEntryLabel(`background-${role}`)
          return (
            <ScreenNavSettingsRow
              key={role}
              itemKey={`background-${role}`}
              item={settings.items[`background-${role}`]}
            >
              <RunSettingSelect
                id={`${fieldId}-background-${role}`}
                ariaLabel={`${SETTING_GROUP_HEADING["background-model"].label}（${label}）`}
                heading={label}
                value={settings.backgroundModels.values[role]}
                options={modelSelectOptions(settings.sessionDefault.modelEffortSupport)}
                disabled={false}
                danger={false}
                layout="list"
                mouth="field"
                title={undefined}
                dot="none"
                onChange={(value) => {
                  settings.backgroundModels.onChange(role, value)
                }}
              />
            </ScreenNavSettingsRow>
          )
        })}
      </ScreenNavSettingsGroup>
    </>
  )
}

/** 演出の面（見出しなし）。 */
export function ScreenNavSettingsRevealFace(props: ScreenNavSettingsProps): ReactElement {
  const { settings } = props
  const fieldId = useId()

  const reducedMotion = prefersReducedMotion(
    (query) => window.matchMedia(query),
    settings.motion.value,
  )

  return (
    <>
      <ScreenNavSettingsRevealSample
        revealSpeed={settings.revealSpeed.value}
        reducedMotion={reducedMotion}
        pace={settings.speakingPace.values}
      />
      <ScreenNavSettingsRow itemKey="revealSpeed" item={settings.items.revealSpeed}>
        <ScreenNavSettingsChoice
          id={`${fieldId}-reveal-speed`}
          ariaLabel="書き上げる演出の速さ"
          heading="書き上げる速さ"
          labels={REVEAL_SPEED_LABELS}
          value={settings.revealSpeed.value}
          onChange={settings.revealSpeed.onChange}
        />
      </ScreenNavSettingsRow>
      <ScreenNavSettingsRow itemKey="motion" item={settings.items.motion}>
        <ScreenNavSettingsChoice
          id={`${fieldId}-motion`}
          ariaLabel="動きを減らすか"
          heading="動き"
          labels={MOTION_PREFERENCE_LABELS}
          value={settings.motion.value}
          onChange={settings.motion.onChange}
        />
      </ScreenNavSettingsRow>
      <ScreenNavSettingsGroup {...SETTING_GROUP_HEADING["speaking-pace"]}>
        <ScreenNavSettingsRow itemKey="waitingLine" item={settings.items.waitingLine}>
          <ScreenNavSettingsChoice
            id={`${fieldId}-waiting-line`}
            ariaLabel={`${SETTING_GROUP_HEADING["speaking-pace"].label}（待ちの一言）`}
            heading="待ちの一言"
            labels={WAITING_LINE_LABELS}
            value={settings.speakingPace.values.waitingLine}
            onChange={settings.speakingPace.onChangeWaitingLine}
          />
        </ScreenNavSettingsRow>
        <ScreenNavSettingsRow itemKey="progressNudge" item={settings.items.progressNudge}>
          <ScreenNavSettingsChoice
            id={`${fieldId}-progress-nudge`}
            ariaLabel={`${SETTING_GROUP_HEADING["speaking-pace"].label}（進み具合の催促）`}
            heading="進み具合の催促"
            labels={PROGRESS_NUDGE_LABELS}
            value={settings.speakingPace.values.progressNudge}
            onChange={settings.speakingPace.onChangeProgressNudge}
          />
        </ScreenNavSettingsRow>
      </ScreenNavSettingsGroup>
    </>
  )
}

/** タスクの実行の面（見出しなし）。起動スキルを入口のスキルの一覧から選ぶ。 */
export function ScreenNavSettingsLaunchSkillFace(props: ScreenNavSettingsProps): ReactElement {
  const { settings } = props
  const fieldId = useId()
  const options = useLaunchSkillOptions(settings.launchSkill.value)

  return (
    <>
      <ScreenNavSettingsRow itemKey="launchSkill" item={settings.items.launchSkill}>
        <RunSettingSelect
          id={`${fieldId}-launch-skill`}
          ariaLabel="起動するスキル"
          heading="起動するスキル"
          value={settings.launchSkill.value}
          options={options.map((option): RunSettingSelectOption => ({
            value: option.value,
            disabled: false,
            label: option.label,
            icon: undefined,
            row: <RunSettingName danger={false}>{option.label}</RunSettingName>,
          }))}
          disabled={false}
          danger={false}
          layout="list"
          mouth="field"
          title={undefined}
          dot="none"
          onChange={settings.launchSkill.onChange}
        />
      </ScreenNavSettingsRow>
    </>
  )
}
