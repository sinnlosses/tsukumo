// レーン（isolated で起動したワークフロースクリプトの実行1つ）の写しと、レーン宛ての `phase_result` の判定。
// isolated の起動の走り出しは `lane-started` に変え、レーンの実行の写しと `phase_result` はそのレーンのワークプランだけを進める。
// レーンの返却をメインの返却の数（`returnedCount`）に混ぜると、メインの範囲の確定（`settleDelegatedRange`）がレーンの `count` で狂う。
// 走っている実行と写しの agent は持たず、呼ぶ側が引数で渡す。

import type { TaskId } from "../../../shared/session-driver/task-id.ts"
import type { DelegateReturn } from "../../../shared/session/delegate-return.ts"
import {
  laneMergedInMain,
  laneOfRun,
  laneStatusOf,
  type LaneWorkPlan,
  nextLaneWorkPlans,
} from "../../../shared/session/lane-work-plan.ts"
import type { Lane } from "../../../shared/session/lane.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import type { ToolUseId } from "../../../shared/session/tool-use-id.ts"
import {
  isOutOfOrderReturn,
  nextWorkPlan,
  phaseFinishedByReturn,
} from "../../../shared/session/work-plan-fold.ts"
import type { LaneStanding, LatestWorkPlan } from "../../../shared/session/work-plan.ts"
import type { IsolatedLaunch } from "./lane-launch.ts"
import { delegateReturnOf, type PhaseResult } from "./phase-result.ts"

/**
 * `phase_result` の判定。`accepted` の `moved` は帯を動かしたか、`handback` は結果を返却の形にしたもの、`plan` は判定のあとのワークプラン。
 * `destination` は判定したワークプランで、`lane` ならそのレーンのワークプラン（`plan` もそのレーンのもの）。
 * 帯を動かさない呼び出しも差し戻さないが、フェーズの id を持つワークプランで順を外れた申告は `out-of-order` で差し戻す。
 * `step` が判定するワークプランの `phaseIds` に無ければ `unknown-step` で差し戻す。
 */
export type PhaseResultVerdict =
  | {
      readonly kind: "accepted"
      readonly moved: boolean
      readonly handback: DelegateReturn
      readonly plan: LatestWorkPlan
      readonly destination:
        | { readonly kind: "main" }
        | { readonly kind: "lane"; readonly lane: Lane }
    }
  | { readonly kind: "malformed" }
  | { readonly kind: "out-of-order" }
  | { readonly kind: "unknown-step" }

/**
 * `phase_result` の呼び出しの行き先（`WorkPlanReview.routePhaseResult`）。`phaseIds` は `step` を補うときに引く並び。
 * `retry` は、レーンの実行が走っているのに呼んだ agent の実行が写しから分からない呼び出しで、打ち直させる。
 */
export type PhaseResultRoute =
  | { readonly kind: "main"; readonly phaseIds: readonly string[] }
  | { readonly kind: "lane"; readonly lane: Lane; readonly phaseIds: readonly string[] }
  | { readonly kind: "retry" }

/** レーン宛ての判定。レーンへ預けた呼び出しでなければ `not-lane`。 */
type LaneJudgement = PhaseResultVerdict | { readonly kind: "not-lane" }

type RunOwner =
  | { readonly kind: "main" }
  | { readonly kind: "lane"; readonly lane: Lane; readonly plan: LaneWorkPlan["plan"] }

type CarriedRun = { readonly kind: "carried"; readonly taskId: string } | { readonly kind: "none" }

type LaneStarted = Extract<SessionEvent, { readonly kind: "lane-started" }>
type WorkflowStarted = Extract<SessionEvent, { readonly kind: "workflow-started" }>
type WorkflowProgress = Extract<SessionEvent, { readonly kind: "workflow-progress" }>

export type LaneTable = {
  /** `PreToolUse` が通した isolated の起動を、同じ `toolUseId` の `workflow-started` まで預かる。 */
  readonly holdLaunch: (toolUseId: ToolUseId, launch: IsolatedLaunch) => void
  /** 呼んだ agent の実行 `agentRun` がレーンのときだけ、呼び出しの ID をそのレーンへ預ける。 */
  readonly holdCall: (toolUseId: ToolUseId, agentRun?: TaskId) => void
  /** 呼び出しの ID を預けたレーン。1回引き当てたら忘れる。 */
  readonly takeCall: (toolUseId?: ToolUseId) => Lane | undefined
  /**
   * 呼び出しの ID がレーンへ預けたものなら、そのレーンのワークプランで判定して進める。預けた呼び出しは1回で忘れる。
   * `result` が無い（形が崩れた）呼び出しと、預けていない呼び出しは `not-lane`。
   */
  readonly judgeResult: (toolUseId?: ToolUseId, result?: PhaseResult) => LaneJudgement
  /**
   * `phase_result` の呼び出しの行き先を解く。呼んだ agent の実行がレーンなら `lane` で、呼び出しの ID をそのレーンへ預ける。
   * `agentRun` は呼んだ agent の写しの実行（写しに無ければ無し）、`runningRuns` は走っている実行。
   * 写しに無い agent は、レーンの実行が走っているあいだ agent ごとに1回だけ `retry`。ほかは `main`。
   */
  readonly route: (
    call: { readonly agentId?: string; readonly toolUseId?: ToolUseId },
    context: {
      readonly agentRun?: TaskId
      readonly runningRuns: ReadonlySet<TaskId>
      readonly mainPhaseIds: readonly string[]
    },
  ) => PhaseResultRoute
  /**
   * 実行が走っているレーンのタスクの ID。走り出しを待つ起動は数えない
   * （ほかのフックに拒まれた起動の預かりは依頼の終わりまで残り、数えると同じタスクの次の起動を止めてしまう）。
   */
  readonly runningTaskIds: (runningRuns: ReadonlySet<TaskId>) => readonly string[]
  /** レーンごとのタスクの ID と状態（`laneStatusOf`）。`runningRuns` は走っている実行、`main` はメインのワークプラン。 */
  readonly standings: (
    runningRuns: ReadonlySet<TaskId>,
    main: LatestWorkPlan,
  ) => readonly LaneStanding[]
  /** その実行がレーンか。 */
  readonly ownsRun: (run: TaskId) => boolean
  /** その実行のレーンとそのワークプラン。レーンの実行でなければ `main`。 */
  readonly ofRun: (run: TaskId) => RunOwner
  /** レーンの実行の写しを、そのレーンのワークプランだけへ流す。 */
  readonly progress: (event: WorkflowProgress) => void
  /** 預かった起動と同じ `toolUseId` の走り出しなら `lane-started` に変えて返す。預かりが無ければ空。 */
  readonly start: (event: WorkflowStarted) => readonly SessionEvent[]
  /**
   * 新しい依頼で、決着していないレーン（実行が走っているか、マージ待ち）だけ持ち越した印を付けて残し、ほかは忘れる。
   * 持ち越し済みのレーンは、実行が走っているあいだだけ残す。`runningRuns` は走っている実行、`main` は依頼の前のメインのワークプラン。
   */
  readonly reset: (runningRuns: ReadonlySet<TaskId>, main: LatestWorkPlan) => void
  /** その実行が、前の依頼から持ち越したレーンのものなら、そのレーンのタスクの ID。 */
  readonly carriedTaskIdOfRun: (run: TaskId) => CarriedRun
  /** 持ち越したレーンのうち、停止していない（走っているか、マージ待ちの）レーンのタスクの ID。 */
  readonly carriedUnsettledTaskIds: (runningRuns: ReadonlySet<TaskId>) => readonly string[]
}

/** {@link LaneTable} を1つ作る。 */
export function createLaneTable(): LaneTable {
  // 走り出しを待つ isolated の起動、走り出したレーン、レーンへ預けた `phase_result` と `speak` の呼び出し、打ち直させた agent。
  let launches: ReadonlyMap<ToolUseId, IsolatedLaunch> = new Map()
  let lanes: readonly LaneWorkPlan[] = []
  let laneCalls: ReadonlyMap<ToolUseId, Lane> = new Map()
  let retriedAgents: ReadonlySet<string> = new Set()
  let carriedTaskIds: ReadonlySet<string> = new Set()

  const holdCall: LaneTable["holdCall"] = (toolUseId, agentRun) => {
    const entry = agentRun === undefined ? undefined : laneOfRun(lanes, agentRun)
    if (entry !== undefined) {
      laneCalls = new Map([...laneCalls, [toolUseId, entry.lane]])
    }
  }

  const takeCall: LaneTable["takeCall"] = (toolUseId) => {
    const lane = toolUseId === undefined ? undefined : laneCalls.get(toolUseId)
    laneCalls = new Map([...laneCalls].filter(([called]) => called !== toolUseId))
    return lane
  }

  /** レーンへ預けた `phase_result` を、そのレーンのワークプランで判定する。 */
  const judgeLane = ({ lane, plan }: LaneWorkPlan, result: PhaseResult): PhaseResultVerdict => {
    const { position } = result
    if (position.kind === "step" && !plan.phaseIds.includes(position.step)) {
      return { kind: "unknown-step" }
    }
    const handback = delegateReturnOf(result)
    if (isOutOfOrderReturn(plan, handback)) {
      return { kind: "out-of-order" }
    }
    const destination = { kind: "lane", lane } as const
    if (phaseFinishedByReturn(plan, handback).kind !== "finished") {
      return { kind: "accepted", moved: false, handback, plan, destination }
    }
    lanes = nextLaneWorkPlans(lanes, { kind: "lane-returned", lane, handback })
    const advanced = nextWorkPlan(plan, { kind: "delegate-returned", handback })
    return { kind: "accepted", moved: true, handback, plan: advanced, destination }
  }

  return {
    holdLaunch: (toolUseId, launch) => {
      launches = new Map([...launches, [toolUseId, launch]])
    },
    holdCall,
    takeCall,
    judgeResult: (toolUseId, result) => {
      const laneCall = takeCall(toolUseId)
      const lane = laneCall === undefined ? undefined : laneOfRun(lanes, laneCall.run)
      return lane === undefined || result === undefined
        ? { kind: "not-lane" }
        : judgeLane(lane, result)
    },
    route: ({ agentId, toolUseId }, { agentRun, runningRuns, mainPhaseIds }) => {
      const main = { kind: "main", phaseIds: mainPhaseIds } as const
      if (agentId === undefined) {
        return main
      }
      if (agentRun === undefined) {
        const laneRunning = lanes.some((entry) => runningRuns.has(entry.lane.run))
        if (!laneRunning || retriedAgents.has(agentId)) {
          return main
        }
        retriedAgents = new Set([...retriedAgents, agentId])
        return { kind: "retry" }
      }
      const lane = laneOfRun(lanes, agentRun)
      if (lane === undefined || toolUseId === undefined) {
        return main
      }
      holdCall(toolUseId, agentRun)
      return { kind: "lane", lane: lane.lane, phaseIds: lane.plan.phaseIds }
    },
    runningTaskIds: (runningRuns) =>
      lanes.filter(({ lane }) => runningRuns.has(lane.run)).map(({ lane }) => lane.taskId),
    standings: (runningRuns, main) =>
      lanes
        .filter(({ lane }) => !carriedTaskIds.has(lane.taskId))
        .map((entry) => ({
          taskId: entry.lane.taskId,
          status: laneStatusOf(
            entry,
            !runningRuns.has(entry.lane.run),
            laneMergedInMain(main, entry.lane.taskId),
          ),
        })),
    ownsRun: (run) => laneOfRun(lanes, run) !== undefined,
    ofRun: (run) => {
      const entry = laneOfRun(lanes, run)
      return entry === undefined ? { kind: "main" } : { kind: "lane", ...entry }
    },
    progress: (event) => {
      lanes = nextLaneWorkPlans(lanes, event)
    },
    start: (event) => {
      const launch = event.toolUseId === undefined ? undefined : launches.get(event.toolUseId)
      if (launch === undefined) {
        return []
      }
      launches = new Map([...launches].filter(([launched]) => launched !== event.toolUseId))
      const started: LaneStarted = {
        kind: "lane-started",
        lane: { taskId: launch.taskId, run: event.taskId },
        plan: launch.plan,
      }
      lanes = nextLaneWorkPlans(lanes, started)
      return [started]
    },
    reset: (runningRuns, main) => {
      lanes = lanes.filter((entry) => {
        const running = runningRuns.has(entry.lane.run)
        if (carriedTaskIds.has(entry.lane.taskId)) {
          return running
        }
        const status = laneStatusOf(entry, !running, laneMergedInMain(main, entry.lane.taskId))
        return status === "running" || status === "awaiting-merge"
      })
      carriedTaskIds = new Set(lanes.map(({ lane }) => lane.taskId))
      launches = new Map()
      laneCalls = new Map()
      retriedAgents = new Set()
    },
    carriedTaskIdOfRun: (run) => {
      const taskId = laneOfRun(lanes, run)?.lane.taskId
      return taskId !== undefined && carriedTaskIds.has(taskId)
        ? { kind: "carried", taskId }
        : { kind: "none" }
    },
    carriedUnsettledTaskIds: (runningRuns) =>
      lanes
        .filter(({ lane }) => carriedTaskIds.has(lane.taskId))
        .filter(
          (entry) => laneStatusOf(entry, !runningRuns.has(entry.lane.run), false) !== "stopped",
        )
        .map(({ lane }) => lane.taskId),
  }
}
