// 休止してよいかと、休止から起こすときに渡し直す実行設定を、`SessionState` だけから決める。
// 止めない場合の「起動中・切り替え中」は状態に出ないので、代の側（駆動が起き上がる前は鳴らしても何もしない）が持つ。

import { isPermissionMode, type PermissionMode } from "../../../shared/session/run-setting-value.ts"
import { permissionModeValue } from "../../../shared/session/session-info.ts"
import type { SessionState } from "../../../shared/session/session-state.ts"
import type { HibernationCarry } from "../../session-driver/core/session-driver.ts"

/** 休止に入る時点の実行設定を読んだ結果。許可モードが知らない語なら、引き継げないので休止しない。 */
export type CarryReading =
  | { readonly kind: "carried"; readonly carry: HibernationCarry }
  | { readonly kind: "unknown-permission-mode" }

/**
 * 休止の予算から見た、claude の子の姿。
 *
 * - `absent`: 休止中か終わったあとで、子が無い
 * - `held`: 子はあるが休止できない（件数の上限には数える）
 * - `idle`: 休止できる。`since` は手すきになった時刻
 */
export type HibernationStanding =
  | { readonly kind: "absent" }
  | { readonly kind: "held" }
  | { readonly kind: "idle"; readonly since: number }

export function holdsAwake(state: SessionState): boolean {
  return (
    state.turn.kind === "running" ||
    state.pending.length > 0 ||
    state.permissionDenials.length > 0 ||
    state.backgroundTasks.length > 0 ||
    state.scheduledWakeups > 0
  )
}

export function carryOf(state: SessionState): CarryReading {
  const permissionMode = reportedPermissionMode(state)
  if (permissionMode.kind === "unknown") {
    return { kind: "unknown-permission-mode" }
  }
  return {
    kind: "carried",
    carry: {
      ...(state.model === undefined ? {} : { model: state.model }),
      ...(state.effort === undefined ? {} : { effort: state.effort }),
      ...(permissionMode.kind === "known" ? { permissionMode: permissionMode.mode } : {}),
    },
  }
}

type PermissionModeReading =
  | { readonly kind: "known"; readonly mode: PermissionMode }
  | { readonly kind: "unknown" }
  | { readonly kind: "none" }

/** 切り替えを受け付けた値は見届けるまで `session` に入らないので、受け付けの印の値を先に読む。 */
function reportedPermissionMode(state: SessionState): PermissionModeReading {
  const mark = state.settingMarks.permissionMode
  if (mark.kind === "accepted") {
    return readPermissionMode(mark.value)
  }
  if (state.session.kind === "running") {
    return readPermissionMode(permissionModeValue(state.session.permissionMode))
  }
  return { kind: "none" }
}

function readPermissionMode(raw: string): PermissionModeReading {
  return isPermissionMode(raw) ? { kind: "known", mode: raw } : { kind: "unknown" }
}
