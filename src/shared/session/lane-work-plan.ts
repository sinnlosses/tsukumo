// レーンのワークプラン（レーンの中のフェーズの並びと今の位置）を、イベントと記録から畳む決まりと、写しと返却の行き先の判定。
// メインのワークプランとは別の並びに持ち、レーンの実行の写しをメインのワークプランへ通さない。

import { isDeepEqual, omit } from "remeda"

import { hasTaskStatus, type TaskSummaryResult } from "../repository/task-summary.ts"
import type { BackgroundTask } from "../session-driver/background-task.ts"
import type { TaskId } from "../session-driver/task-id.ts"
import type { Lane, LaneStatus, LaneTaskId } from "./lane.ts"
import { rememberedFold } from "./remembered-fold.ts"
import type { SessionEvent } from "./session-event.ts"
import { workPlanRecords } from "./session-record-edit.ts"
import type { CarriedLane, SessionRecord } from "./session-record.ts"
import { currentWorkPlan, nextWorkPlan, type WorkPlanEvent, workPlanOf } from "./work-plan-fold.ts"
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

/** 記録から畳んだレーンのワークプラン。`own` は今の依頼のレーン、`carried` は前の依頼から持ち越したレーン。 */
export type LaneWorkPlans = {
  readonly own: readonly LaneWorkPlan[]
  readonly carried: readonly CarriedLane[]
}

const NO_LANE_WORK_PLANS = { own: [], carried: [] } as const satisfies LaneWorkPlans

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
 * レーンの状態。`ended` は実行の終わりの通知が届いたか、`merged` はそのレーンのタスクをマージしたか。
 * 終わっていて、レーンのワークプランの済んでいないフェーズが1つ以下（最後の送り出しにいる）なら、
 * マージしていれば `merged`、そうでなければ `awaiting-merge`。
 * 送り出しの手前で終わっていれば `stopped`。
 */
export function laneStatusOf({ plan }: LaneWorkPlan, ended: boolean, merged: boolean): LaneStatus {
  if (!ended) {
    return "running"
  }
  if (phaseCount(plan.phases) - finishedPhaseCount(plan) > 1) {
    return "stopped"
  }
  return merged ? "merged" : "awaiting-merge"
}

/** 今の依頼のレーンのマージ。メインのワークプランで id がレーンのタスクの ID のフェーズが済んでいるか。 */
export function laneMergedInMain(main: LatestWorkPlan, taskId: LaneTaskId): boolean {
  return (
    main.kind === "planned" &&
    plannedPhasesOf(main).some(
      (phase) => main.phaseIds[phase.index] === taskId && phase.state === "done",
    )
  )
}

/**
 * 持ち越したレーンのマージ。タスク一覧でタスクが `done` か、読めた一覧に無い（閉じた課題だけが件数の上限で一覧から落ちる）とき。
 * 一覧が読めないあいだはマージしていないと読む。
 */
export function taskMergedIn(tasks: TaskSummaryResult, taskId: LaneTaskId): boolean {
  if (tasks.kind !== "known") {
    return false
  }
  const task = tasks.items.find((item) => item.id === taskId)
  return task === undefined || hasTaskStatus(task, "done")
}

/** レーンの題。メインの並列の群の要素の名前で、群に引けなければタスク ID。 */
export function laneTitleOf(main: LatestWorkPlan, taskId: LaneTaskId): string {
  if (main.kind !== "planned") {
    return taskId
  }
  return (
    plannedPhasesOf(main).find((phase) => main.phaseIds[phase.index] === taskId)?.name ?? taskId
  )
}

/** 決着していないレーン。`own` は今の依頼のレーンに題を付けたもの。 */
export type UnsettledLanes = {
  readonly own: readonly (LaneWorkPlan & { readonly title: string })[]
  readonly carried: readonly CarriedLane[]
}

/**
 * 記録から畳んだレーンのうち、動いている（実行が `runningRuns` にある）か、マージ待ちのもの。
 * マージは、持ち越したレーンはタスク一覧、今の依頼のレーンはメインのワークプランで読む。
 */
export function unsettledLanesOf(
  records: readonly SessionRecord[],
  runningRuns: ReadonlySet<TaskId>,
  tasks: TaskSummaryResult,
): UnsettledLanes {
  const { own, carried } = currentLaneWorkPlans(records)
  const main = currentWorkPlan(records)
  return {
    carried: carried.filter(
      (entry) => !isSettled(entry, runningRuns, taskMergedIn(tasks, entry.lane.taskId)),
    ),
    own: own
      .filter((entry) => !isSettled(entry, runningRuns, laneMergedInMain(main, entry.lane.taskId)))
      .map((entry) => ({ ...entry, title: laneTitleOf(main, entry.lane.taskId) })),
  }
}

/**
 * 新しい依頼の直前の記録から、依頼をまたいで持ち越すレーン。持ち越し済みのレーンが先で、今の依頼のレーンが続く。
 * {@link unsettledLanesOf} のレーンのうち、今の依頼のレーンはタスクがまだ閉じていないものだけ。
 * 持ち越し済みのレーンは題と起点を引き継ぎ、今の依頼のレーンは直前の依頼の `request` の記録を起点にする。
 */
export function carriedLanesOf(
  records: readonly SessionRecord[],
  runningRuns: ReadonlySet<TaskId>,
  tasks: TaskSummaryResult,
): readonly CarriedLane[] {
  const { own, carried } = unsettledLanesOf(records, runningRuns, tasks)
  const previousRequest = records.findLast((record) => record.kind === "request")
  if (previousRequest === undefined) {
    return carried
  }
  const origin = { turnId: previousRequest.turnId, at: previousRequest.time }
  const newlyCarried = own
    .filter((entry) => !taskMergedIn(tasks, entry.lane.taskId))
    .map((entry): CarriedLane => ({ ...entry, origin }))
  return [...carried, ...newlyCarried]
}

/** 動いているワークフロースクリプトの実行。 */
export function runningRunsOf(backgroundTasks: readonly BackgroundTask[]): ReadonlySet<TaskId> {
  return new Set(
    backgroundTasks.filter((task) => task.kind === "workflow").map((task) => task.taskId),
  )
}

/** 今のやり取りで決着した（マージしたか、止めた）レーン。今の依頼のレーンが先で、持ち越したレーンが続く。 */
export function settledLanesOf(
  records: readonly SessionRecord[],
  runningRuns: ReadonlySet<TaskId>,
  tasks: TaskSummaryResult,
): readonly Lane[] {
  const { own, carried } = currentLaneWorkPlans(records)
  const main = currentWorkPlan(records)
  return [
    ...own.filter((entry) =>
      isSettled(entry, runningRuns, laneMergedInMain(main, entry.lane.taskId)),
    ),
    ...carried.filter((entry) =>
      isSettled(entry, runningRuns, taskMergedIn(tasks, entry.lane.taskId)),
    ),
  ].map((entry) => entry.lane)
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
  const current = currentLaneWorkPlans(records)
  const previous: readonly LaneWorkPlan[] = [...current.own, ...current.carried]
  if (
    event.kind === "workflow-progress" &&
    laneOfRun(previous, event.progress.taskId) === undefined
  ) {
    return workPlanRecords(records, event, at)
  }
  const next = nextLaneWorkPlanSet(current, event)
  return [...next.own, ...next.carried]
    .filter((entry) => !previous.some((before) => isDeepEqual(before, entry)))
    .map(({ lane, plan }): SessionRecord => ({
      ...plan,
      kind: "lane-work-plan",
      lane,
      time: { kind: "stamped", at },
    }))
}

/**
 * 記録の並びから畳んだレーンのワークプランの並び。`request` で両方を空にし、`lanes-carried` で持ち越したレーンを置く。
 * `lane-work-plan` の記録は、タスクが持ち越したレーンにあればその並びを、無ければ今の依頼のレーンの並びを、レーンごとの最新にする。
 */
export function currentLaneWorkPlans(records: readonly SessionRecord[]): LaneWorkPlans {
  return foldLaneWorkPlans(records)
}

const foldLaneWorkPlans = rememberedFold<LaneWorkPlans>(NO_LANE_WORK_PLANS, (lanes, record) => {
  switch (record.kind) {
    case "request":
      return NO_LANE_WORK_PLANS
    case "lanes-carried":
      return { ...lanes, carried: record.lanes }
    case "lane-work-plan": {
      const next = { lane: record.lane, plan: workPlanOf(record) }
      return lanes.carried.some((entry) => entry.lane.taskId === record.lane.taskId)
        ? { ...lanes, carried: lanes.carried.map((entry) => replacedPlan(entry, next)) }
        : { ...lanes, own: withLane(lanes.own, next) }
    }
    default:
      return lanes
  }
})

/**
 * レーン1本の所要を計る記録の並び。そのタスクの `lane-work-plan` の記録を `work-plan` の形に写して `advanceWorkPlanTrail` で畳む。
 * メインの `work-plan` の記録は読まず、`report` はメインと同じく区間を閉じる。
 * `request` は、`across` が `closes`（既定）なら区間を閉じ、`continues`（持ち越したレーン）なら読まない。
 * レーンの最初の記録は範囲の頭のフェーズが始まった時刻なので、そのフェーズも最初の記録から測る。
 */
export function laneTrailOf(
  records: readonly SessionRecord[],
  taskId: LaneTaskId,
  across: RequestAcross = "closes",
): WorkPlanTrail {
  const trail = records.reduce<WorkPlanTrail>(
    (advanced, record) => advanceLaneTrail(advanced, record, taskId, across),
    EMPTY_WORK_PLAN_TRAIL,
  )
  return { ...trail, startsAtFirstRecord: true }
}

/** レーンの所要の並びが `request` をどう扱うか。持ち越したレーンは依頼をまたいで測り続ける。 */
type RequestAcross = "closes" | "continues"

/**
 * {@link laneTrailOf} の1件ぶん。`record` を1件なぞったあとのレーン `taskId` の並び。
 * 最初の記録は並びを作り直すので、`startsAtFirstRecord` は毎回付け直す。
 */
export function advanceLaneTrail(
  trail: WorkPlanTrail,
  record: SessionRecord,
  taskId: LaneTaskId,
  across: RequestAcross = "closes",
): WorkPlanTrail {
  return { ...laneStep(trail, record, taskId, across), startsAtFirstRecord: true }
}

function laneStep(
  trail: WorkPlanTrail,
  record: SessionRecord,
  taskId: LaneTaskId,
  across: RequestAcross,
): WorkPlanTrail {
  switch (record.kind) {
    case "lane-work-plan":
      return record.lane.taskId === taskId
        ? advanceWorkPlanTrail(trail, { ...omit(record, ["lane"]), kind: "work-plan" })
        : trail
    case "work-plan":
      return trail
    case "request":
      return across === "continues" ? trail : advanceWorkPlanTrail(trail, record)
    default:
      return advanceWorkPlanTrail(trail, record)
  }
}

/** 決着した（マージしたか、止めた）レーンか。 */
function isSettled(
  entry: LaneWorkPlan,
  runningRuns: ReadonlySet<TaskId>,
  merged: boolean,
): boolean {
  const status = laneStatusOf(entry, !runningRuns.has(entry.lane.run), merged)
  return status === "merged" || status === "stopped"
}

/** 同じタスクのレーンがあればその位置で置き換え、無ければ末尾に足す。 */
function withLane(lanes: readonly LaneWorkPlan[], next: LaneWorkPlan): readonly LaneWorkPlan[] {
  return lanes.some((entry) => entry.lane.taskId === next.lane.taskId)
    ? lanes.map((entry) => (entry.lane.taskId === next.lane.taskId ? next : entry))
    : [...lanes, next]
}

function advancedLanes<Entry extends LaneWorkPlan>(
  lanes: readonly Entry[],
  run: TaskId,
  event: Extract<WorkPlanEvent, { readonly kind: "delegate-returned" | "workflow-progress" }>,
): readonly Entry[] {
  return lanes.map((entry) => {
    if (entry.lane.run !== run) {
      return entry
    }
    const plan = nextWorkPlan(entry.plan, event)
    return plan.kind === "planned" ? { ...entry, plan } : entry
  })
}

/** `request` 以外のレーンのイベント1件を、持ち越したレーンも含めて畳む。 */
function nextLaneWorkPlanSet(
  lanes: LaneWorkPlans,
  event: Exclude<LaneEvent, { readonly kind: "request" }>,
): LaneWorkPlans {
  switch (event.kind) {
    case "lane-started": {
      if (!lanes.carried.some((entry) => entry.lane.taskId === event.lane.taskId)) {
        return { ...lanes, own: nextLaneWorkPlans(lanes.own, event) }
      }
      const plan = nextWorkPlan({ kind: "none" }, { kind: "work-plan", ...event.plan })
      return plan.kind === "planned"
        ? {
            ...lanes,
            carried: lanes.carried.map((entry) => replacedPlan(entry, { lane: event.lane, plan })),
          }
        : lanes
    }
    case "lane-returned":
      return {
        own: nextLaneWorkPlans(lanes.own, event),
        carried: advancedLanes(lanes.carried, event.lane.run, {
          kind: "delegate-returned",
          handback: event.handback,
        }),
      }
    case "workflow-progress":
      return {
        own: nextLaneWorkPlans(lanes.own, event),
        carried: advancedLanes(lanes.carried, event.progress.taskId, event),
      }
  }
}

/** 持ち越したレーンのうち、`next` と同じタスクのものだけ、題と起点を残してレーンとワークプランを置き換える。 */
function replacedPlan(entry: CarriedLane, next: LaneWorkPlan): CarriedLane {
  return entry.lane.taskId === next.lane.taskId ? { ...entry, ...next } : entry
}
