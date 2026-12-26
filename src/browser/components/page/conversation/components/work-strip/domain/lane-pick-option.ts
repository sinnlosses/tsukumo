// 進み具合のプログレスバーの頭のプルダウン（レーンを選ぶ）の、トリガーと一覧の行の中身。

import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import type { LatestWorkPlan } from "../../../../../../../shared/session/work-plan.ts"
import { workSegmentsOf } from "../../../../../../../shared/session/work-segment.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import { LANE_STATUS_LOOK, type LaneView } from "../../../../../../domain/lane-view.ts"
import type { ShownLane } from "../../../domain/shown-lane.ts"
import { type LaneRowModel, laneRowOf, mainRowOf } from "./lane-row.ts"
import { type LaneSectionHead, laneSectionsOf, MAIN_ROW_ID } from "./lane-section.ts"

export type LanePickOption = LaneRowModel & {
  readonly statusLabel: string
  readonly selected: boolean
  readonly settled: boolean
}

/**
 * ほかのレーン1本の印。動いているレーン（マージ待ちも）は横棒で、`fill` は区間の数に対する済んだ区間の割合（0〜1。区間の中の進みは記録に無い）。
 * 済んだレーンはチェック、止めたレーンは四角。
 */
export type OtherLaneMark =
  | { readonly kind: "bar"; readonly taskId: LaneTaskId; readonly fill: number }
  | { readonly kind: "check"; readonly taskId: LaneTaskId }
  | { readonly kind: "square"; readonly taskId: LaneTaskId }

/** プルダウンの区分1つ。行は区分の中の並び。 */
export type LanePickSection = {
  readonly head: LaneSectionHead
  readonly options: readonly LanePickOption[]
}

/** 「メイン」の行を出す依頼の材料。`main` は今の依頼のメインのワークプラン、`title` はその行の題。 */
export type LanePickMain = { readonly main: LatestWorkPlan; readonly title: string }

/**
 * レーンを出していない依頼（レーンが無い・全部のレーンが決着した）は `none`。`selected` は選んでいる行（「メイン」の行かレーン）。
 * `others` は選んでいない行の印（「メイン」の行があれば先頭、続けてレーンの開始の順）と、
 * 状態ごとの数を言う読み上げの文（レーンだけ数える）。`sections` は区分ごとの行、`options` はその行をつないだ並び。
 */
export type LanePickModel =
  | { readonly kind: "none" }
  | {
      readonly kind: "lanes"
      readonly selected: LanePickOption
      readonly others?: { readonly marks: readonly OtherLaneMark[]; readonly summary: string }
      readonly sections: readonly LanePickSection[]
      readonly options: readonly LanePickOption[]
    }

export function lanePickModelOf(
  lane: ShownLane,
  runs: readonly WorkflowRun[],
  countedUntil: number,
  sectioning?: {
    /** 「メイン」の行を出すときだけ渡す。 */
    readonly mainRow?: LanePickMain
    readonly originTitleOf: (turnId: number) => string
  },
): LanePickModel {
  if (lane.kind === "none" || lane.kind === "all-settled") {
    return { kind: "none" }
  }
  const mainOption =
    sectioning?.mainRow === undefined
      ? undefined
      : mainOptionOf(sectioning.mainRow, lane.kind === "main")
  const optionsOf = (view: LaneView): LanePickOption =>
    optionOf(view, lane.kind === "lane" && view === lane.view, runs, countedUntil)
  const sections = laneSectionsOf(lane.views, {
    mainRow: mainOption !== undefined,
    originTitleOf: sectioning?.originTitleOf ?? (() => ""),
  }).map((section): LanePickSection => ({
    head: section.head,
    options: section.entries.flatMap((entry) =>
      entry.kind === "lane"
        ? [optionsOf(entry.view)]
        : mainOption === undefined
          ? []
          : [mainOption],
    ),
  }))
  const options = sections.flatMap((section) => section.options)
  const selected = options.find((option) => option.selected)
  if (selected === undefined) {
    return { kind: "none" }
  }
  const otherViews = lane.kind === "lane" ? lane.others : lane.views
  const marks = [
    ...(mainOption !== undefined && !mainOption.selected ? [mainMarkOf(mainOption)] : []),
    ...otherViews.map(otherMarkOf),
  ]
  return {
    kind: "lanes",
    selected,
    ...(marks.length === 0 ? {} : { others: { marks, summary: othersSummaryOf(otherViews) } }),
    sections,
    options,
  }
}

function mainOptionOf(input: LanePickMain, selected: boolean): LanePickOption {
  return {
    ...mainRowOf(input.main, input.title),
    statusLabel: LANE_STATUS_LOOK.running.label,
    selected,
    settled: false,
  }
}

function mainMarkOf(option: LanePickOption): OtherLaneMark {
  const done = option.segments.filter((segment) => segment.state === "done").length
  return {
    kind: "bar",
    taskId: MAIN_ROW_ID,
    fill: option.segments.length === 0 ? 0 : done / option.segments.length,
  }
}

function otherMarkOf(view: LaneView): OtherLaneMark {
  const { taskId } = view.lane
  switch (view.status) {
    case "merged":
      return { kind: "check", taskId }
    case "stopped":
      return { kind: "square", taskId }
    case "running":
    case "awaiting-merge": {
      const { segments } = workSegmentsOf(view.plan, { asking: false, finished: false })
      const done = segments.filter((segment) => segment.state === "done").length
      return { kind: "bar", taskId, fill: segments.length === 0 ? 0 : done / segments.length }
    }
  }
}

function othersSummaryOf(others: readonly LaneView[]): string {
  const statuses = [
    "running",
    "awaiting-merge",
    "stopped",
    "merged",
  ] as const satisfies readonly LaneView["status"][]
  const shown = statuses.flatMap((status) => {
    const count = others.filter((view) => view.status === status).length
    return count === 0 ? [] : [`${LANE_STATUS_LOOK[status].label} ${String(count)}`]
  })
  return `ほかに ${String(others.length)} レーン。${shown.join("・")}`
}

function optionOf(
  view: LaneView,
  selected: boolean,
  runs: readonly WorkflowRun[],
  countedUntil: number,
): LanePickOption {
  const look = LANE_STATUS_LOOK[view.status]
  return {
    ...laneRowOf(view, runs, countedUntil),
    statusLabel: look.label,
    selected,
    settled: look.settled,
  }
}
