// 進み具合のプログレスバーに出すレーンを、利用者の選択と、最も新しく手順が始まったレーンへの追随から1本選ぶ。

import { hasAtLeast, map } from "remeda"

import type { LatestWorkPlan } from "../../../../../shared/session/work-plan.ts"
import type { WorkflowStep } from "../../../../../shared/session/workflow-step.ts"
import { LANE_STATUS_LOOK, type LaneView } from "../../../../domain/lane-view.ts"
import type { LanePick } from "../stores/lane-pick.ts"
import {
  laneActivitySourceOf,
  newestSteppedRunOf,
  phaseNamesOf,
  type WorkActivitySource,
  withoutRunsOf,
} from "./work-source-pick.ts"

/**
 * プログレスバーに出すレーン。`none` はレーンの無い依頼。`all-settled` は全部のレーンが決着した依頼で、プログレスバーはメインのワークプランを出す。
 * `views` は全部のレーン、`others` は出していないレーン（どちらも開始の順）。
 */
export type ShownLane =
  | { readonly kind: "none" }
  | { readonly kind: "all-settled"; readonly views: readonly LaneView[] }
  | {
      readonly kind: "lane"
      readonly view: LaneView
      readonly views: readonly LaneView[]
      readonly others: readonly LaneView[]
    }

/**
 * 選んだレーンは、同じやり取りの中で、決着していない（済んだ・止めたでない）か選んだ時点で既に決着していたあいだ保つ。
 * 保たないときは、決着していないレーンのうち最も新しく手順が始まったもの（手順が無ければ最後に開始したもの）に追随する。
 * 全部のレーンが決着したら、選択にかかわらずレーンを出さない（追うレーンが無く、いまの作業はメインにある）。
 */
export function shownLaneOf(
  views: readonly LaneView[],
  pick: LanePick,
  exchange: number,
  workflowSteps: readonly WorkflowStep[],
): ShownLane {
  if (!hasAtLeast(views, 1)) {
    return { kind: "none" }
  }
  const unsettled = views.filter((view) => !LANE_STATUS_LOOK[view.status].settled)
  if (!hasAtLeast(unsettled, 1)) {
    return { kind: "all-settled", views }
  }
  const picked =
    pick.kind === "picked" && pick.exchange === exchange
      ? views.find(
          (candidate) =>
            candidate.lane.taskId === pick.taskId &&
            candidate.lane.run === pick.run &&
            (!LANE_STATUS_LOOK[candidate.status].settled || pick.settledWhenPicked),
        )
      : undefined
  const view = picked ?? followedViewOf(unsettled, workflowSteps)
  const others = views.filter((other) => other !== view)
  return { kind: "lane", view, views, others }
}

/**
 * いまの手順の一文といまの行の源。実行が動いているレーンを出していれば、そのレーンの実行に絞る。
 * 実行が終わったレーン（マージ待ち・済んだ・止めた）は手順を持たないので、ほかのレーンの実行も外し、会話の作業（マージ待ちならメインが進めるマージ）を言う。
 */
export function shownActivitySourceOf(
  lane: ShownLane,
  source: WorkActivitySource,
): WorkActivitySource {
  if (lane.kind !== "lane") {
    return source
  }
  return lane.view.status === "running"
    ? laneActivitySourceOf(source, lane.view.lane.run)
    : withoutRunsOf(
        source,
        lane.views.map((view) => view.lane.run),
      )
}

/** 表示するレーンのワークプラン（レーンが無ければメインのワークプラン）のフェーズの id から名前への引き。 */
export function shownPhaseNamesOf(
  lane: ShownLane,
  main: LatestWorkPlan,
): Readonly<Record<string, string>> {
  return phaseNamesOf(lane.kind === "lane" ? lane.view.plan : main)
}

function followedViewOf(
  pool: readonly [LaneView, ...LaneView[]],
  workflowSteps: readonly WorkflowStep[],
): LaneView {
  const run = newestSteppedRunOf(
    map(pool, (view) => view.lane.run),
    workflowSteps,
  )
  return pool.find((view) => view.lane.run === run) ?? pool[0]
}
