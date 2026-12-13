// レーンのワークプラン（レーンの中のフェーズの並びと今の位置）を、イベントと記録から畳む決まりと、写しと返却の行き先の判定。
// メインのワークプランとは別の並びに持ち、レーンの実行の写しをメインのワークプランへ通さない。

import { isDeepEqual, omit } from "remeda"

import type { TaskId } from "../session-driver/task-id.ts"
import type { Lane, LaneStatus, LaneTaskId } from "./lane.ts"
import type { SessionEvent } from "./session-event.ts"
import { workPlanRecords } from "./session-record-edit.ts"
import type { SessionRecord } from "./session-record.ts"
import { nextWorkPlan, type WorkPlanEvent, workPlanOf } from "./work-plan-fold.ts"
import {
  advanceWorkPlanTrail,
  EMPTY_WORK_PLAN_TRAIL,
  type WorkPlanTrail,
} from "./work-plan-trail.ts"
import {
  finishedPhaseCount,
  type LatestWorkPlan,
  phaseCount,
  type PlannedWorkPlan,
  plannedPhasesOf,
} from "./work-plan.ts"

/** レーンとそのワークプラン。 */
export type LaneWorkPlan = { readonly lane: Lane; readonly plan: PlannedWorkPlan }

type LaneEvent = Extract<
  SessionEvent,
  { readonly kind: "request" | "lane-started" | "lane-returned" | "workflow-progress" }
>

/**
 * イベント1件を受けたあとのレーンのワークプランの並び。並びはレーンの開始の順。
 * `request` で空にし、`lane-started` で足し（同じタスクのレーンがあればその位置で置き換える）、
 * `lane-returned` は同じ実行のレーン、`workflow-progress` は {@link laneOfRun} が当てたレーンだけを `nextWorkPlan` で進める。
 */
export function nextLaneWorkPlans(
  lanes: readonly LaneWorkPlan[],
  event: LaneEvent,
): readonly LaneWorkPlan[] {
  switch (event.kind) {
    case "request":
      return []
    case "lane-started": {
      const plan = nextWorkPlan({ kind: "none" }, { kind: "work-plan", ...event.plan })
      return plan.kind === "planned" ? withLane(lanes, { lane: event.lane, plan }) : lanes
    }
    case "lane-returned":
      return advancedLanes(lanes, event.lane.run, {
        kind: "delegate-returned",
        handback: event.handback,
      })
    case "workflow-progress":
      return advancedLanes(lanes, event.progress.taskId, event)
  }
}

/** ワークフロースクリプトの実行が当たるレーンのワークプラン。レーンの実行でなければ undefined（メインの経路）。 */
export function laneOfRun(lanes: readonly LaneWorkPlan[], run: TaskId): LaneWorkPlan | undefined {
  return lanes.find((entry) => entry.lane.run === run)
}

/**
 * レーンの状態。`ended` は実行の終わりの通知が届いたか。
 * 終わっていて、レーンのワークプランの済んでいないフェーズが1つ以下（最後の送り出しにいる）なら、
 * メインのワークプランで id がレーンのタスクの ID のフェーズが済んでいれば `merged`、そうでなければ `awaiting-merge`。
 * 送り出しの手前で終わっていれば `stopped`。
 */
export function laneStatusOf(
  { lane, plan }: LaneWorkPlan,
  ended: boolean,
  main: LatestWorkPlan,
): LaneStatus {
  if (!ended) {
    return "running"
  }
  if (phaseCount(plan.phases) - finishedPhaseCount(plan) > 1) {
    return "stopped"
  }
  const mainFinished =
    main.kind === "planned" &&
    plannedPhasesOf(main).some(
      (phase) => main.phaseIds[phase.index] === lane.taskId && phase.state === "done",
    )
  return mainFinished ? "merged" : "awaiting-merge"
}

/**
 * レーンのイベントとワークフロースクリプトの写し1件で登録する記録。
 * 記録から畳んだレーンのワークプランを {@link nextLaneWorkPlans} で畳み、変わったレーンだけを届いた時刻で1件ずつ登録する。
 * 写しの実行がレーンでなければ、メインのワークプランの記録（`workPlanRecords`）を返す。
 */
export function laneWorkPlanRecords(
  records: readonly SessionRecord[],
  event: Extract<
    LaneEvent,
    { readonly kind: "lane-started" | "lane-returned" | "workflow-progress" }
  >,
  at: number,
): readonly SessionRecord[] {
  const lanes = currentLaneWorkPlans(records)
  if (event.kind === "workflow-progress" && laneOfRun(lanes, event.progress.taskId) === undefined) {
    return workPlanRecords(records, event, at)
  }
  return nextLaneWorkPlans(lanes, event)
    .filter((next) => !lanes.some((previous) => isDeepEqual(previous, next)))
    .map(({ lane, plan }): SessionRecord => ({
      ...plan,
      kind: "lane-work-plan",
      lane,
      time: { kind: "stamped", at },
    }))
}

/** 記録の並びから畳んだレーンのワークプランの並び。`request` で空にし、`lane-work-plan` の記録をレーンごとの最新にする。 */
export function currentLaneWorkPlans(records: readonly SessionRecord[]): readonly LaneWorkPlan[] {
  return records.reduce<readonly LaneWorkPlan[]>((lanes, record) => {
    switch (record.kind) {
      case "request":
        return []
      case "lane-work-plan":
        return withLane(lanes, { lane: record.lane, plan: workPlanOf(record) })
      default:
        return lanes
    }
  }, [])
}

/**
 * レーン1本の所要を計る記録の並び。そのタスクの `lane-work-plan` の記録を `work-plan` の形に写して `advanceWorkPlanTrail` で畳む。
 * メインの `work-plan` の記録は読まず、`request` と `report` はメインと同じく区間を閉じる。
 * レーンの最初の記録は範囲の頭のフェーズが始まった時刻なので、そのフェーズも最初の記録から測る。
 */
export function laneTrailOf(records: readonly SessionRecord[], taskId: LaneTaskId): WorkPlanTrail {
  const trail = records.reduce<WorkPlanTrail>(
    (advanced, record) => advanceLaneTrail(advanced, record, taskId),
    EMPTY_WORK_PLAN_TRAIL,
  )
  return { ...trail, startsAtFirstRecord: true }
}

/**
 * {@link laneTrailOf} の1件ぶん。`record` を1件なぞったあとのレーン `taskId` の並び。
 * 最初の記録は並びを作り直すので、`startsAtFirstRecord` は毎回付け直す。
 */
export function advanceLaneTrail(
  trail: WorkPlanTrail,
  record: SessionRecord,
  taskId: LaneTaskId,
): WorkPlanTrail {
  return { ...laneStep(trail, record, taskId), startsAtFirstRecord: true }
}

function laneStep(trail: WorkPlanTrail, record: SessionRecord, taskId: LaneTaskId): WorkPlanTrail {
  switch (record.kind) {
    case "lane-work-plan":
      return record.lane.taskId === taskId
        ? advanceWorkPlanTrail(trail, { ...omit(record, ["lane"]), kind: "work-plan" })
        : trail
    case "work-plan":
      return trail
    default:
      return advanceWorkPlanTrail(trail, record)
  }
}

/** 同じタスクのレーンがあればその位置で置き換え、無ければ末尾に足す。 */
function withLane(lanes: readonly LaneWorkPlan[], next: LaneWorkPlan): readonly LaneWorkPlan[] {
  return lanes.some((entry) => entry.lane.taskId === next.lane.taskId)
    ? lanes.map((entry) => (entry.lane.taskId === next.lane.taskId ? next : entry))
    : [...lanes, next]
}

function advancedLanes(
  lanes: readonly LaneWorkPlan[],
  run: TaskId,
  event: Extract<WorkPlanEvent, { readonly kind: "delegate-returned" | "workflow-progress" }>,
): readonly LaneWorkPlan[] {
  return lanes.map((entry) => {
    if (entry.lane.run !== run) {
      return entry
    }
    const plan = nextWorkPlan(entry.plan, event)
    return plan.kind === "planned" ? { lane: entry.lane, plan } : entry
  })
}
