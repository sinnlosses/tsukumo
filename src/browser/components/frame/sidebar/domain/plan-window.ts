// プラン使用量の語彙。取れた状態（`PlanUsageState`）から描く枠（5時間・7日の2つと、モデルごとの7日）を起こし、警告にするかを決める。

import type { PlanUsage, PlanUsageModelWindow } from "../../../../../shared/usage/plan-usage.ts"

/** 高いときの境目（%）。見本（`QUOTA-Sidebar.dc.html`「2 高いとき」）の値。 */
const WARN_THRESHOLD_PERCENTAGE = 80

/**
 * 描くために要る形。`pending` はまだ一度も取れていないときだけの骨組み用（`fetching` は常に `true`）。
 * `unavailable` の `takenAt` は「最後に失敗した時刻」で、まだ一度も応答が届いていなければ `undefined`。
 */
export type PlanUsageState =
  | { readonly kind: "pending" }
  | { readonly kind: "ready"; readonly usage: PlanUsage; readonly takenAt: number }
  | { readonly kind: "unavailable"; readonly takenAt?: number }
  | { readonly kind: "hibernating" }

export type WindowDisplay = {
  readonly utilization?: number
  readonly resetsAt?: number
}

/** 描く5時間枠と7日間枠の2つ（モデルごとの枠は `modelWindowsOf`）。取れないときは `undefined`（一言に置き換える）。 */
export function windowsOf(
  state: PlanUsageState,
): { readonly fiveHour: WindowDisplay; readonly sevenDay: WindowDisplay } | undefined {
  if (state.kind === "ready") {
    return state.usage
  }
  if (state.kind === "pending") {
    const empty: WindowDisplay = { utilization: undefined, resetsAt: undefined }
    return { fiveHour: empty, sevenDay: empty }
  }
  return undefined
}

/** モデルごとの7日間枠。取れていないときは無い（枠の数はサーバの知らせで決まるので、骨組みも出さない）。 */
export function modelWindowsOf(state: PlanUsageState): readonly PlanUsageModelWindow[] {
  return state.kind === "ready" ? state.usage.modelWindows : []
}

/** 警告の色にするか。取れていないときは警告にしない。 */
export function isPlanWindowWarn(window: WindowDisplay): boolean {
  return window.utilization !== undefined && window.utilization >= WARN_THRESHOLD_PERCENTAGE
}
