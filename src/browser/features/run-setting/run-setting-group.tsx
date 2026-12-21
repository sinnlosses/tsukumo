// モデル・effort・許可モードの3つの操作子。入力欄の下の行に置く（広い画面も狭い画面も同じ部品）。
// 札は絵・いまの名前・開く印を並べ、押すと `RunSettingSelect` が吊り下げのカードを開く。名前を隠して印だけにする幅は CSS が決める。
// キーボードの操作・読み上げ・選択肢の開き方はブラウザに任せ、何の値かは `aria-label` と `title` に「モデル Opus 5.5」の形で渡す。

import { useId, type ReactElement } from "react"

import { isModelAlias } from "../../../shared/session/run-setting-value.ts"
import { permissionModeValue } from "../../../shared/session/session-info.ts"
import { EFFORT_PLACEHOLDER_VALUE, effortLabel } from "../../domain/effort-label.ts"
import { modelDisplayNameOf } from "./model-label.ts"
import { type SettingDot, useModelPermission } from "./model-permission.ts"
import { PERMISSION_MODE_LABELS, permissionModeLabel } from "./permission-mode-label.ts"
import styles from "./run-setting-group.module.css"
import {
  effortSelectOptions,
  modelSelectOptions,
  permissionModeSelectOptions,
  unknownModelOption,
  unknownPermissionModeOption,
} from "./run-setting-option.tsx"
import { RunSettingSelect } from "./run-setting-select.tsx"

export function RunSettingGroup(): ReactElement {
  const control = useModelPermission()
  const modelSelectId = useId()
  const effortSelectId = useId()
  const permissionModeSelectId = useId()

  const modelText = modelDisplayNameOf(control.model, control.modelEffortSupport)
  const permissionModeText = permissionModeLabel(control.permissionMode)
  const { effort } = control
  const effortName = effort.kind === "known" ? effortLabel(effort.value) : effort.reason
  const effortValue = effort.kind === "known" ? effort.value : EFFORT_PLACEHOLDER_VALUE

  return (
    <div className={styles["run-setting-group"]} role="group" aria-label="実行の設定">
      <RunSettingSelect
        id={modelSelectId}
        ariaLabel={`モデル ${modelText}`}
        heading="モデル"
        value={control.model}
        options={[
          ...modelSelectOptions(control.modelEffortSupport),
          ...(isModelAlias(control.model) ? [] : [unknownModelOption(control.model)]),
        ]}
        disabled={false}
        danger={false}
        layout="list"
        mouth="chip"
        title={dotTitle(`モデル ${modelText}`, control.modelDot)}
        dot={control.modelDot}
        onChange={control.onSetModel}
      />
      <RunSettingSelect
        id={effortSelectId}
        ariaLabel={`effort ${effortName}`}
        heading="effort"
        value={effortValue}
        options={effortSelectOptions(effort)}
        disabled={effort.kind !== "known"}
        danger={false}
        layout="row"
        mouth="chip"
        title={dotTitle(`effort ${effortName}`, control.effortDot)}
        dot={control.effortDot}
        onChange={control.onSetEffort}
      />
      <RunSettingSelect
        id={permissionModeSelectId}
        ariaLabel={`許可モード ${permissionModeText}`}
        heading="許可モード"
        value={permissionModeValue(control.permissionMode)}
        options={[
          ...permissionModeSelectOptions(PERMISSION_MODE_LABELS.map(([mode]) => mode)),
          ...(typeof control.permissionMode === "string"
            ? []
            : [unknownPermissionModeOption(control.permissionMode.raw)]),
        ]}
        disabled={false}
        danger={control.permissionModeDangerous}
        layout="list"
        mouth="chip"
        title={dotTitle(`許可モード ${permissionModeText}`, control.permissionModeDot)}
        dot={control.permissionModeDot}
        onChange={control.onSetPermissionMode}
      />
    </div>
  )
}

function dotTitle(title: string, dot: SettingDot): string {
  switch (dot) {
    case "accepted":
      return `${title} ・ 受け付けた`
    case "confirmed":
      return `${title} ・ 効いた`
    case "none":
      return title
  }
}
