// 設定の点（`SettingMark`）を、切り替えを受け付けたとき・効いているのを見届けたときに付け替える畳み込みと、見届けた値をいま効いている値の欄へ写す畳み込み。

import { sameModel } from "./model-name.ts"
import type { SettingConfirmation } from "./session-event-setting.ts"
import type { SessionState } from "./session-state.ts"
import { NO_SETTING_MARK, type SettingName, type SettingOrigin } from "./setting-mark.ts"

/**
 * 切り替えを受け付けた印を付ける（見届ける前の印は新しい値と時刻で付け直し、`from` は最初の切り替えの前の値を引き継ぐ）。
 * 見届ける前に `from` へ戻したときは印を消す（戻したことが点の有無で分かる）。
 * `running` になる前は付けない（起こした直後の `effort-changed` で、起動のたびに点が出てしまう）。
 */
export function withAcceptedMark(
  state: SessionState,
  setting: SettingName,
  value: string,
  origin: SettingOrigin,
  at: number,
): SessionState {
  return state.session.kind === "running"
    ? withUserAcceptedMark(state, setting, value, origin, at)
    : state
}

/**
 * 利用者の切り替えでしか流れない合図の印。`running` の前でも付ける。
 * 続きから起こしたセッションは最初の送信まで `init` が届かないので、その間の切り替えも点で示す。
 */
export function withUserAcceptedMark(
  state: SessionState,
  setting: SettingName,
  value: string,
  origin: SettingOrigin,
  at: number,
): SessionState {
  const current = state.settingMarks[setting]
  const from = current.kind === "accepted" ? current.from : origin
  const reverted = from.kind === "known" && sameSettingValue(state, setting, from.value, value)
  return {
    ...state,
    settingMarks: {
      ...state.settingMarks,
      [setting]: reverted ? NO_SETTING_MARK : { kind: "accepted", value, at, from },
    },
  }
}

export function withConfirmedMark(
  state: SessionState,
  confirmation: SettingConfirmation,
  at: number,
): SessionState {
  const mark = state.settingMarks[confirmation.setting]
  return mark.kind === "accepted" && settingValueMatches(state, confirmation, mark.value)
    ? {
        ...state,
        settingMarks: {
          ...state.settingMarks,
          [confirmation.setting]: { kind: "confirmed", value: mark.value, at },
        },
      }
    : state
}

/** 見届けた値を、その設定がいま効いている値の欄へ写す。model は写さない。許可モードは `running` のときだけ写す。 */
export function withConfirmedValue(
  state: SessionState,
  confirmation: SettingConfirmation,
): SessionState {
  switch (confirmation.setting) {
    case "model":
      return state
    case "effort":
      return { ...state, effort: confirmation.value }
    case "permissionMode":
      return state.session.kind === "running"
        ? { ...state, session: { ...state.session, permissionMode: confirmation.value } }
        : state
  }
}

/** 見届けた値がすでにその欄にあるか（{@link withConfirmedValue} で写しても値が動かないか）。 */
export function holdsConfirmedValue(
  state: SessionState,
  confirmation: SettingConfirmation,
): boolean {
  switch (confirmation.setting) {
    case "model":
      return true
    case "effort":
      return state.effort === confirmation.value
    case "permissionMode":
      return state.session.kind !== "running" || state.session.permissionMode === confirmation.value
  }
}

function settingValueMatches(
  state: SessionState,
  confirmation: SettingConfirmation,
  accepted: string,
): boolean {
  return sameSettingValue(state, confirmation.setting, confirmation.value, accepted)
}

/** モデルだけ、表で同じモデルに引ける別名と正規の ID を同じ値とみなす。 */
function sameSettingValue(
  state: SessionState,
  setting: SettingName,
  left: string,
  right: string,
): boolean {
  return setting === "model" ? sameModel(state.modelEffortSupport, left, right) : left === right
}
