// ピルの上段に並べるレーンのタブの値。

import { range, sortBy, sum } from "remeda"

import type { LaneStatus, LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import { LANE_STATUS_LOOK } from "../../../../../../domain/lane-view.ts"
import type { LaneRowModel } from "./lane-row.ts"
import { MAIN_ROW_ID } from "./lane-section.ts"

/**
 * 選んでいないレーン1本の印。動いているレーン（マージ待ちも）は横棒で、`fill` は区間の数に対する済んだ区間の割合（0〜1。区間の中の進みは記録に無い）。
 * 済んだレーンはチェック、止めたレーンは四角。
 */
export type OtherLaneMark =
  | { readonly kind: "bar"; readonly taskId: LaneTaskId; readonly fill: number }
  | { readonly kind: "check"; readonly taskId: LaneTaskId }
  | { readonly kind: "square"; readonly taskId: LaneTaskId }

/**
 * タブ1つ。`position` は選んでいる、決着していないタブだけが持ち、ほかは空。
 * `label` は読み上げの名前「<タスク ID>、<状態>[、<位置>]、<題>」。
 */
export type LaneTab = {
  readonly taskId: LaneTaskId
  readonly status: LaneStatus
  readonly mark: OtherLaneMark
  readonly position: string
  readonly selected: boolean
  readonly title: string
  readonly label: string
}

/** `rows` の順のまま写す。渡す順は「メイン」→ レーンの開始の順。 */
export function laneTabsOf(
  rows: readonly (LaneRowModel & { readonly selected: boolean })[],
): readonly LaneTab[] {
  return rows.map((row) => {
    const look = LANE_STATUS_LOOK[row.status]
    const position = row.selected && !look.settled ? row.position : ""
    return {
      taskId: row.taskId,
      status: row.status,
      mark: otherMarkOf(row),
      position,
      selected: row.selected,
      title: row.title,
      label: [row.taskId, look.label, position, row.title].filter((part) => part !== "").join("、"),
    }
  })
}

const SEND_RANK = {
  merged: 0,
  stopped: 1,
  running: 2,
  "awaiting-merge": 2,
} as const satisfies Record<LaneStatus, number>

/** 「ほか」へ送る順。選んだタブは含まない。済んだ → 止めた → 動いている（マージ待ちも）の順で、同じ状態では並びの後ろから送る。 */
export function sendOrderOf<T extends { readonly status: LaneStatus; readonly selected: boolean }>(
  tabs: readonly T[],
): readonly T[] {
  return sortBy(tabs.filter((tab) => !tab.selected).toReversed(), (tab) => SEND_RANK[tab.status])
}

export type LaneTabFit = {
  /** 並びの順のまま。選んだタブは必ず入る。 */
  readonly shown: readonly LaneTaskId[]
  /** `none` は「ほか」を出さない。`counts` は状態ごとの印と数、`plain` は「ほか n」。 */
  readonly more: "none" | "counts" | "plain"
}

/** 上段に出すタブと「ほか」の形を、測った幅から選ぶ。`available` が 0（まだ測れない）なら全部出す。 */
export function laneTabFitOf(input: {
  readonly available: number
  readonly gap: number
  readonly tabs: readonly {
    readonly taskId: LaneTaskId
    readonly width: number
    readonly selected: boolean
    readonly status: LaneStatus
  }[]
  readonly moreWidth: { readonly counts: number; readonly plain: number }
}): LaneTabFit {
  const { available, gap, tabs, moreWidth } = input
  const all = tabs.map((tab) => tab.taskId)
  const order = sendOrderOf(tabs)
  if (available === 0 || order.length === 0) {
    return { shown: all, more: "none" }
  }
  for (const hiddenCount of range(0, order.length + 1)) {
    const hidden = order.slice(0, hiddenCount)
    const shown = tabs.filter((tab) => !hidden.includes(tab))
    const boxes = [
      ...shown.map((tab) => tab.width),
      ...(hiddenCount === 0 ? [] : [moreWidth.counts]),
    ]
    if (sum(boxes) + gap * (boxes.length - 1) <= available) {
      return {
        shown: shown.map((tab) => tab.taskId),
        more: hiddenCount === 0 ? "none" : "counts",
      }
    }
  }
  return {
    shown: tabs.filter((tab) => tab.selected).map((tab) => tab.taskId),
    more: moreWidth.plain < moreWidth.counts ? "plain" : "counts",
  }
}

const SUMMARY_STATUSES = [
  "running",
  "awaiting-merge",
  "stopped",
  "merged",
] as const satisfies readonly LaneStatus[]

/** 「ほか」が隠すタブを言う読み上げの文。レーンだけを数え、「メイン」は名前で言う。 */
export function moreSummaryOf(hidden: readonly LaneTab[]): string {
  const lanes = hidden.filter((tab) => tab.taskId !== MAIN_ROW_ID)
  const parts = [
    ...(lanes.length === hidden.length ? [] : [MAIN_ROW_ID]),
    ...(lanes.length === 0 ? [] : [`${String(lanes.length)} レーン`]),
  ]
  const counts = SUMMARY_STATUSES.flatMap((status) => {
    const count = lanes.filter((tab) => tab.status === status).length
    return count === 0 ? [] : [`${LANE_STATUS_LOOK[status].label} ${String(count)}`]
  })
  return `ほかに ${parts.join("と ")}${counts.length === 0 ? "" : `。${counts.join("・")}`}`
}

/** 隠れたタブの印の種類ごとの数。0 の種類は出さない。 */
export function laneMarkCountsOf(
  hidden: readonly LaneTab[],
): readonly { readonly kind: OtherLaneMark["kind"]; readonly count: number }[] {
  return (["bar", "check", "square"] as const).flatMap((kind) => {
    const count = hidden.filter((tab) => tab.mark.kind === kind).length
    return count === 0 ? [] : [{ kind, count }]
  })
}

function otherMarkOf(row: LaneRowModel): OtherLaneMark {
  const { taskId, segments } = row
  switch (row.status) {
    case "merged":
      return { kind: "check", taskId }
    case "stopped":
      return { kind: "square", taskId }
    case "running":
    case "awaiting-merge": {
      const done = segments.filter((segment) => segment.state === "done").length
      return { kind: "bar", taskId, fill: segments.length === 0 ? 0 : done / segments.length }
    }
  }
}
