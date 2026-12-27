// ピルの上段のレーンのタブと、「ほか」から開く一覧の行の中身。

import type { LatestWorkPlan } from "../../../../../../../shared/session/work-plan.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import { LANE_STATUS_LOOK, type LaneView } from "../../../../../../domain/lane-view.ts"
import type { ShownLane } from "../../../domain/shown-lane.ts"
import { type LaneRowModel, laneRowOf, mainRowOf } from "./lane-row.ts"
import { type LaneSectionHead, laneSectionsOf } from "./lane-section.ts"
import { type LaneTab, laneTabsOf } from "./lane-tab.ts"

export type LanePickOption = LaneRowModel & {
  readonly selected: boolean
  readonly settled: boolean
}

/** 一覧の区分1つ。行は区分の中の並び。 */
export type LanePickSection = {
  readonly head: LaneSectionHead
  readonly options: readonly LanePickOption[]
}

/** 「メイン」の行を出す依頼の材料。`main` は今の依頼のメインのワークプラン、`title` はその行の題。 */
export type LanePickMain = { readonly main: LatestWorkPlan; readonly title: string }

/**
 * レーンを出していない依頼（レーンが無い・全部のレーンが決着した）は `none`。
 * `tabs` は「メイン」の行があれば先頭、続けてレーンの開始の順。`soleTitle` はレーンが1本のときのそのレーンの題で、2本以上は空（「メイン」は本数に数えない）。
 * `sections` は区分ごとの行、`options` はその行をつないだ並び。
 */
export type LanePickModel =
  | { readonly kind: "none" }
  | {
      readonly kind: "lanes"
      readonly tabs: readonly LaneTab[]
      readonly soleTitle: string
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
  const tabs = laneTabsOf([
    ...(mainOption === undefined ? [] : [mainOption]),
    ...lane.views.map(optionsOf),
  ])
  if (!tabs.some((tab) => tab.selected)) {
    return { kind: "none" }
  }
  const [firstView] = lane.views
  return {
    kind: "lanes",
    tabs,
    soleTitle: firstView !== undefined && lane.views.length === 1 ? firstView.title : "",
    sections,
    options: sections.flatMap((section) => section.options),
  }
}

function mainOptionOf(input: LanePickMain, selected: boolean): LanePickOption {
  return {
    ...mainRowOf(input.main, input.title),
    selected,
    settled: false,
  }
}

function optionOf(
  view: LaneView,
  selected: boolean,
  runs: readonly WorkflowRun[],
  countedUntil: number,
): LanePickOption {
  return {
    ...laneRowOf(view, runs, countedUntil),
    selected,
    settled: LANE_STATUS_LOOK[view.status].settled,
  }
}
