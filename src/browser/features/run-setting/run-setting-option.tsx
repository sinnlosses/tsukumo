// モデル・effort・許可モードの吊り下げのカードの選択肢（`RunSettingSelectOption`）の組み立て。
// 入力欄の操作子（`RunSettingGroup`）と設定の「新しいセッション」が、同じ行の中身を使う。
//
// 絵は道具の線画なのでコードに置く（キャラクターの中身ではない）。
// モデルは頭文字を丸で囲み、effort は段の数だけ伸びる棒、許可モードは盾の形の違いで見分ける。
// 名前の span の `data-part="name"` は、設定の欄の閉じた口が名前だけを拾う目印。

import clsx from "clsx"
import {
  Shield,
  ShieldCheck,
  ShieldEllipsis,
  ShieldHalf,
  ShieldOff,
  ShieldQuestionMark,
  type LucideIcon,
} from "lucide-react"
import type { ReactElement } from "react"

import type { EffortLevel, PermissionMode } from "../../../shared/session/run-setting-value.ts"
import type { ModelEffortSupport } from "../../../shared/session/session-event-setting.ts"
import {
  EFFORT_LABELS,
  EFFORT_PLACEHOLDER_VALUE,
  effortLabel,
  effortShortLabel,
  modelEffortNote,
  type EffortSelect,
} from "../../domain/effort-label.ts"
import { MODEL_LABELS, modelDescription, modelDisplayNameOf } from "./model-label.ts"
import {
  BYPASS_PERMISSIONS_NOTICE,
  PERMISSION_MODE_LABELS,
  permissionModeShieldFill,
  permissionModeShortLabel,
} from "./permission-mode-label.ts"
import styles from "./run-setting-option.module.css"
import selectStyles from "./run-setting-select.module.css"
import type { RunSettingSelectOption } from "./run-setting-select.tsx"

const PERMISSION_MODE_ICON = {
  default: ShieldQuestionMark,
  acceptEdits: ShieldHalf,
  auto: ShieldCheck,
  plan: ShieldEllipsis,
  bypassPermissions: ShieldOff,
} satisfies Record<PermissionMode, LucideIcon>

/** 選択肢は別名（`MODEL_LABELS`）だけで、名前は SDK の表示名（「Opus 5.5」）を出す。狭い画面の札の短い語は版を付けない別名のラベル。 */
export function modelSelectOptions(
  support: readonly ModelEffortSupport[],
): readonly RunSettingSelectOption[] {
  return MODEL_LABELS.map(([value, label]) => {
    const description = modelDescription(value)
    const note = modelEffortNote(value, support)
    const name = modelDisplayNameOf(value, support)
    return {
      value,
      disabled: false,
      label: name,
      icon: <ModelIcon letter={label.slice(0, 1)} />,
      row: (
        <>
          <RunSettingName danger={false} short={label}>
            {name}
          </RunSettingName>
          <span className={styles["run-setting-select-detail"]}>
            {description.summary}
            {note !== undefined && ` ・ ${note}`}
          </span>
          <ModelWeight weight={description.weight} />
        </>
      ),
    }
  })
}

export function unknownModelOption(name: string): RunSettingSelectOption {
  return {
    value: name,
    disabled: false,
    label: name,
    icon: <ModelIcon letter={name.slice(0, 1).toUpperCase()} />,
    row: (
      <RunSettingName danger={false} short={name}>
        {name}
      </RunSettingName>
    ),
  }
}

export function effortSelectOptions(effort: EffortSelect): readonly RunSettingSelectOption[] {
  if (effort.kind !== "known") {
    return [
      {
        value: EFFORT_PLACEHOLDER_VALUE,
        disabled: true,
        label: effort.reason,
        icon: <EffortBars litCount={0} />,
        row: <RunSettingName danger={false}>{effort.reason}</RunSettingName>,
      },
    ]
  }
  const currentLitCount = effortLitCount(effort.value)
  return effort.options.map((value) => ({
    value,
    disabled: false,
    label: effortLabel(value),
    // 閉じた口は選ばれている行の絵だけが写る。選ばれていない行の絵は出ない（`.is-row` が消す）。
    icon: <EffortBars litCount={effortLitCount(value)} />,
    row: (
      <>
        <EffortBar litCount={currentLitCount} atIndex={effortLitCount(value) - 1} />
        <RunSettingName danger={false} short={effortShortLabel(value)}>
          {effortLabel(value)}
        </RunSettingName>
      </>
    ),
  }))
}

/** 知らない許可モードが届いたときに末尾へ足す行。絵は何の強さも名乗らない素の盾で、字は届いた語。 */
export function unknownPermissionModeOption(raw: string): RunSettingSelectOption {
  return {
    value: raw,
    disabled: false,
    label: raw,
    icon: (
      <span className={styles["run-setting-shield"]} data-fill="empty">
        <Shield size={16} strokeWidth={1.9} aria-hidden="true" />
      </span>
    ),
    row: (
      <RunSettingName danger={false} short={raw}>
        {raw}
      </RunSettingName>
    ),
  }
}

export function permissionModeSelectOptions(
  modes: readonly PermissionMode[],
): readonly RunSettingSelectOption[] {
  return PERMISSION_MODE_LABELS.filter(([value]) => modes.includes(value)).map(([value, label]) => {
    const PermissionIcon = PERMISSION_MODE_ICON[value]
    const dangerous = value === "bypassPermissions"
    return {
      value,
      disabled: false,
      label,
      icon: (
        <span className={styles["run-setting-shield"]} data-fill={permissionModeShieldFill(value)}>
          <PermissionIcon size={16} strokeWidth={1.9} aria-hidden="true" />
        </span>
      ),
      row: (
        <>
          <RunSettingName danger={dangerous} short={permissionModeShortLabel(value)}>
            {label}
          </RunSettingName>
          {dangerous && (
            <span className={clsx(styles["run-setting-select-detail"], styles["is-danger"])}>
              {BYPASS_PERMISSIONS_NOTICE}
            </span>
          )}
        </>
      ),
    }
  })
}

/** 吊り下げのカードの1行の名前。 */
export function RunSettingName(props: {
  readonly children: string
  readonly danger: boolean
  /** 狭い画面の札だけが名前の代わりに出す短い語（`data-part="short"`）。 */
  readonly short?: string
}): ReactElement {
  return (
    <>
      <span
        className={clsx(styles["run-setting-select-name"], props.danger && styles["is-danger"])}
        data-part="name"
      >
        {props.children}
      </span>
      {props.short !== undefined && (
        <span className={styles["run-setting-select-short"]} data-part="short" aria-hidden="true">
          {props.short}
        </span>
      )}
    </>
  )
}

/** モデルの頭文字を丸で囲んだ印。 */
function ModelIcon(props: { readonly letter: string }): ReactElement {
  return (
    <span className={styles["run-setting-model"]}>
      <span className={styles["run-setting-model-letter"]}>{props.letter}</span>
    </span>
  )
}

/** モデルの重さ。狐火の●を `weight` の数だけ灯す。 */
function ModelWeight(props: { readonly weight: number }): ReactElement {
  return (
    <span className={styles["run-setting-weight"]} aria-hidden="true">
      {"●".repeat(props.weight)}
    </span>
  )
}

/**
 * effort の段の棒。段の数だけ並べ、いまの段まで字の色で塗る（`litCount` が 0 なら全部を弱い色）。
 * 閉じた口の絵（選ばれている行だけが写る）。 */
function EffortBars(props: { readonly litCount: number }): ReactElement {
  return (
    <span className={styles["run-setting-effort"]} aria-hidden="true">
      {EFFORT_LABELS.map(([value], index) => (
        <span
          key={value}
          className={clsx(
            styles["run-setting-effort-bar"],
            index < props.litCount && styles["is-lit"],
          )}
          style={{ height: `${String(4 + index * 2.5)}px` }}
        />
      ))}
    </span>
  )
}

/** 開いた列の、1つの段ぶんの棒。いまの段（`litCount`）までを塗る。 */
function EffortBar(props: { readonly litCount: number; readonly atIndex: number }): ReactElement {
  return (
    <span
      className={clsx(
        selectStyles["run-setting-effort-bar-row"],
        props.atIndex < props.litCount && selectStyles["is-lit"],
      )}
      style={{ height: `${String(12 + props.atIndex * 8)}px` }}
      aria-hidden="true"
    />
  )
}

/** effort の段の位置（1始まり）。段の名前が一致する棒まで灯す。 */
function effortLitCount(value: EffortLevel): number {
  return EFFORT_LABELS.findIndex(([level]) => level === value) + 1
}
