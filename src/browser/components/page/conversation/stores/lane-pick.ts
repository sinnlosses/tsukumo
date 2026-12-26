// 進み具合のプログレスバーのプルダウンで利用者が選んだレーン。記録には持たない画面の状態で、
// プログレスバーの外（タブの題）からも同じ選択を読めるよう store に持つ。

import { create } from "zustand"

import type { TaskId } from "../../../../../shared/session-driver/task-id.ts"
import type { LaneTaskId } from "../../../../../shared/session/lane.ts"
import { onSessionSwitch } from "../../../../stores/session-overview.ts"

/**
 * `follow` は選んでいない（最も新しく手順が始まったレーンに追随する）。
 * `main` は選んだやり取りの「メイン」（今の依頼のメインのワークプラン）を選んだ形。
 * `picked` は選んだやり取り（`MainViewContent` の `exchange`）とレーンのタスク ID・実行と、選んだ時点でそのレーンが決着していたか。
 * 止めたレーンの再開は新しい実行になるので、実行が替わった選択は使わない。
 */
export type LanePick =
  | { readonly kind: "follow" }
  | { readonly kind: "main"; readonly exchange: number }
  | {
      readonly kind: "picked"
      readonly exchange: number
      readonly taskId: LaneTaskId
      readonly run: TaskId
      readonly settledWhenPicked: boolean
    }

type LanePickState = {
  readonly pick: LanePick
  readonly pickLane: (exchange: number, taskId: LaneTaskId, run: TaskId, settled: boolean) => void
  readonly pickMain: (exchange: number) => void
}

export const useLanePick = create<LanePickState>()((set) => ({
  pick: { kind: "follow" },
  pickMain: (exchange) => {
    set({ pick: { kind: "main", exchange } })
  },
  pickLane: (exchange, taskId, run, settled) => {
    set({ pick: { kind: "picked", exchange, taskId, run, settledWhenPicked: settled } })
  },
}))

onSessionSwitch(() => {
  useLanePick.setState({ pick: { kind: "follow" } })
})
