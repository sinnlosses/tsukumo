// `work_plan` の差し戻し（形の崩れ・フェーズの一足飛び）と、いまのワークプランの立ち位置。
// `phase_result` の `count` を受けたあとの `work_plan` は、委譲先のフェーズの範囲のフェーズの数をその `count` で確定する。
// 一足飛びは、同じ依頼の中で同じフェーズの並びのまま、済んだフェーズ（並びを平らにして数える）を1回で2つ以上増やした呼び出し。
// 一足飛びで越えたフェーズにはフェーズのまとめが無く、メインビューの中間レポートがそのフェーズだけ抜けるため。
// 飛ばしたフェーズ（`skippedPhases`）は、前に印なしに済んでいたフェーズを新しく入れる呼び出しを差し戻す。
// 前に受け付けた印は、まだ済んでいるフェーズのぶんだけ今回の指定に合算する。
//
// 判定の窓口は handler だけ（`WorkPlanReview.judge`・`WorkPlanReview.judgeResult`）。
// 委譲先の返却（`delegate-handed-back`）は本文を読まず、委譲ゲートと注記（`phase-result-called` を受けた委譲先かどうかで文が変わる）だけを立て、イベントは捨てる。
// ワークフロースクリプト（`Workflow`）の完了の知らせ（`workflow-started` で覚えた `taskId` の `task-notified`）も、返却と同じく委譲ゲートと注記を立てて捨てる。
// 覚えるワークプランは `nextWorkPlan` で畳んだ結果だけで、忘れる区切りも返却と `report` での進め方もここでは決めない。
// 覚えの欄は `WorkPlanReviewState` で、イベントごとにどれが戻るかはその遷移の関数が決める。
//
// 差し戻したあと同じターンで受け付けた呼び出しが無いことも覚え、`report` の差し戻し（`ReportReview`）が `standing` で読む。
// ターンの区切りは `session-info`（ターンの頭に毎回届く）と `turn-finished`。
//
// `WorkPlanReview.pass` が `work-plan-called` を同じ呼び出しの `tool-finished` まで預かり、`isError`（差し戻したら true）に従って描くか捨てるかを決める。
// transcript から組み直すときも結果は残っているので、`pass` だけを通せば同じ並びになる。

import type { Lane } from "../../../shared/session/lane.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import type { ToolUseId } from "../../../shared/session/tool-use-id.ts"
import {
  type DelegatedRange,
  finishedPhaseCount,
  isMidWay,
  type LatestWorkPlan,
  NO_DELEGATED_RANGE,
  parseWorkPlanCall,
  phaseCount,
  type WorkPlanStanding,
  settleDelegatedRange,
  type WorkPlanCall,
} from "../../../shared/session/work-plan.ts"
import { bandPositionText, handbackNoteText } from "./band-position.ts"
import type { IsolatedLaunch } from "./lane-launch.ts"
import { createLaneTable, type PhaseResultRoute, type PhaseResultVerdict } from "./lane-table.ts"
import { parsePhaseResult } from "./phase-result.ts"
import { skipsPhase, writesReturnedSummary } from "./work-plan-advance-rule.ts"
import {
  acceptPlan,
  closeByReport,
  copyWorkflowProgress,
  declareStopped,
  dropHandbackLines,
  finishTurn,
  finishWorkflow,
  handBack,
  holdCall,
  INITIAL_WORK_PLAN_REVIEW_STATE,
  markResultCaller,
  marksSkipLate,
  returnPhaseResult,
  seeSessionInfo,
  settleCall,
  settleJudgement,
  startRequest,
  startTurn,
  startWorkflow,
  withPreviousMarks,
  type WorkPlanReviewState,
  type WorkPlanVerdict,
} from "./work-plan-review-state.ts"

export type { WorkPlanVerdict }

export type WorkPlanReview = {
  /** `work_plan` の handler から、届いた引数のままで呼ぶ。 */
  readonly judge: (input: unknown) => WorkPlanVerdict
  /**
   * `phase_result` の handler から、届いた引数のままで呼ぶ。受け付けたら、帯のフェーズを済ませる条件を満たすときだけワークプランを進める。
   * 委譲ゲートと注記は触らない。`skipped` で済ませたフェーズの名前は、同じ依頼のあいだ飛ばしたフェーズとして覚える。
   * `toolUseId` は呼び出しの ID で、{@link WorkPlanReview.routePhaseResult} がレーンへ預けた呼び出しなら、そのレーンのワークプランで判定して進める
   * （メインのワークプラン・返却の数・まとめ・飛ばした印は触らない）。
   */
  readonly judgeResult: (input: unknown, toolUseId?: ToolUseId) => PhaseResultVerdict
  /** `PreToolUse` が通した isolated の `Workflow` の起動を、同じ `toolUseId` の `workflow-started` まで預かる。 */
  readonly holdLaunch: (toolUseId: ToolUseId, launch: IsolatedLaunch) => void
  /** 実行が走っているレーンのタスクの ID。走り出しを待つ起動は数えない。 */
  readonly runningLaneTaskIds: () => readonly string[]
  /**
   * `PreToolUse` から、`phase_result` の呼び出しの行き先を解く。呼んだ agent の写しの実行がレーンなら `lane` で、呼び出しの ID をそのレーンへ預ける。
   * 写しに無い agent は、レーンの実行が走っているあいだ agent ごとに1回だけ `retry`。ほかは `main`。
   * `toolInput` が `stopped` のフェーズの結果として読めれば、その agent を {@link WorkPlanReview.declaredStopped} に覚える。
   */
  readonly routePhaseResult: (call: {
    readonly agentId?: string
    readonly toolUseId?: ToolUseId
    readonly toolInput?: unknown
  }) => PhaseResultRoute
  /**
   * `PreToolUse` から、サブエージェントの `speak` の呼び出しを渡す。呼んだ agent の写しの実行がレーンのときだけ、そのレーンへ預ける。
   */
  readonly holdLaneCall: (call: { readonly agentId: string; readonly toolUseId: ToolUseId }) => void
  /** `holdLaneCall` が預けた呼び出しのレーン。1回引き当てたら忘れる。預けていなければ undefined。 */
  readonly takeLaneCall: (toolUseId?: ToolUseId) => Lane | undefined
  /** この agent が `phase_result` で `stopped` を申告したか。 */
  readonly declaredStopped: (agentId: string) => boolean
  /** いまのワークプランの立ち位置（{@link WorkPlanStanding}）。 */
  readonly standing: () => WorkPlanStanding
  /** 返却が届いてから、メインの `work_plan` が受け付けられるまでのあいだ真。 */
  readonly gateRaised: () => boolean
  /** 受け付け済みのワークプランが無いあいだ真。差し戻されただけでは真のまま、`request` で真に戻る。 */
  readonly planMissing: () => boolean
  /** 返却が届いたレーンのタスクの ID（印が下りるまで）。 */
  readonly gateLaneTaskIds: () => readonly string[]
  /**
   * 受け付け済みのワークプラン（返却やワークフロースクリプトの写しで進めた位置を含む）。無ければ `none`。
   * `agentId` の写しの実行がレーンなら、そのレーンのワークプラン。
   */
  readonly latestPlan: (agentId?: string) => LatestWorkPlan
  /** ワークフロースクリプトの写しで、この agent がいるフェーズの題（フェーズの id）。写しに無ければ undefined。 */
  readonly workflowAgentPhase: (agentId: string) => string | undefined
  /** 受け付け済みのワークプランの委譲先のフェーズの範囲。ワークプランが無ければ `none`。 */
  readonly delegatedRange: () => DelegatedRange
  /** 受け付け済みのワークプランのプログレスバーの位置の文（返却で進めた位置を含む）。ワークプランが無ければ空。 */
  readonly bandPosition: () => string
  /**
   * 返却を運ぶメインの入力に添える注記（`handbackNoteText`）を取り出し、溜めた返却を忘れる。
   * 溜めるのはワークプランがあるときの返却だけで、受け付けた `work_plan`・`request`・`turn-started` で捨てる。無ければ空。
   */
  readonly takeHandbackNote: () => string
  /** 返却を溜めていて、注記をまだ取り出していないか。 */
  readonly handbackNotePending: () => boolean
  /**
   * 届いたイベントを流してよい並びに変える。
   * `work-plan-called` は同じ `toolUseId` の `tool-finished` まで預かり、`isError` でなければその直前に `work-plan` として出す。
   * 預かったままターンが終わった呼び出し（結果の届かなかった呼び出し）は、`turn-finished` の直前に出す。
   */
  readonly pass: (event: SessionEvent) => readonly SessionEvent[]
}

/** {@link WorkPlanReview} を1つ作る。セッション1つに1つ。 */
export function createWorkPlanReview(): WorkPlanReview {
  let state: WorkPlanReviewState = INITIAL_WORK_PLAN_REVIEW_STATE
  const laneTable = createLaneTable()

  /** 覚えを変えずに判定する。`accepted` の `plan` は前の飛ばした印を合算したもの。 */
  const judgeWellFormed = (call: WorkPlanCall): WorkPlanVerdict => {
    const { accepted, returnedCount, workflowTasks, gate } = state
    if (call.plan.current === call.plan.phases.length) {
      return { kind: "closed-by-plan" }
    }
    const plan = settleDelegatedRange(
      call,
      accepted.kind === "planned" ? accepted.delegatedRange : NO_DELEGATED_RANGE,
      returnedCount,
    )
    if (plan === undefined) {
      return { kind: "malformed" }
    }
    if (
      isMidWay(plan) &&
      plan.phaseSummary === "" &&
      !writesReturnedSummary(accepted, plan, gate.summaryReturned)
    ) {
      return { kind: "summary-missing" }
    }
    if (accepted.kind === "planned" && skipsPhase(accepted, plan)) {
      return { kind: "skipped-phase" }
    }
    if (marksSkipLate(state, plan)) {
      return { kind: "skip-mark-late" }
    }
    const carried = laneTable
      .carriedUnsettledTaskIds(workflowTasks)
      .filter((taskId) => call.plan.phaseIds.includes(taskId))
    if (carried.length > 0) {
      return { kind: "carried-lane", taskIds: carried }
    }
    return { kind: "accepted", plan: withPreviousMarks(state, plan) }
  }

  return {
    judge: (input) => {
      const call = parseWorkPlanCall(input)
      const verdict: WorkPlanVerdict =
        call === undefined ? { kind: "malformed" } : judgeWellFormed(call)
      state =
        verdict.kind === "accepted"
          ? settleJudgement(acceptPlan(state, verdict.plan))
          : settleJudgement(state, verdict.kind)
      return verdict
    },
    judgeResult: (input, toolUseId) => {
      const result = parsePhaseResult(input)
      const laneVerdict = laneTable.judgeResult(toolUseId, result)
      if (laneVerdict.kind !== "not-lane") {
        return laneVerdict
      }
      if (result === undefined) {
        return { kind: "malformed" }
      }
      const returned = returnPhaseResult(state, result)
      state = returned.state
      return returned.verdict
    },
    holdLaunch: laneTable.holdLaunch,
    runningLaneTaskIds: () => laneTable.runningTaskIds(state.workflowTasks),
    routePhaseResult: (call) => {
      if (call.agentId !== undefined && parsePhaseResult(call.toolInput)?.outcome === "stopped") {
        state = declareStopped(state, call.agentId)
      }
      const { accepted, workflowAgents, workflowTasks } = state
      return laneTable.route(call, {
        agentRun: call.agentId === undefined ? undefined : workflowAgents.get(call.agentId)?.run,
        runningRuns: workflowTasks,
        mainPhaseIds: accepted.kind === "planned" ? accepted.phaseIds : [],
      })
    },
    holdLaneCall: ({ agentId, toolUseId }) => {
      laneTable.holdCall(toolUseId, state.workflowAgents.get(agentId)?.run)
    },
    takeLaneCall: laneTable.takeCall,
    declaredStopped: (agentId) => state.stoppedAgents.has(agentId),
    standing: () => {
      const { accepted, unansweredRejection, workflowTasks } = state
      if (unansweredRejection) {
        return { kind: "rejected" }
      }
      if (accepted.kind === "none") {
        return { kind: "none" }
      }
      const remaining = phaseCount(accepted.phases) - finishedPhaseCount(accepted)
      const lanes = laneTable.standings(workflowTasks, accepted)
      return lanes.length === 0
        ? { kind: "planned", remaining }
        : { kind: "planned", remaining, lanes }
    },
    gateRaised: () => state.gate.raised,
    gateLaneTaskIds: () => state.gate.laneTaskIds,
    planMissing: () => state.accepted.kind === "none",
    latestPlan: (agentId) => {
      const run = agentId === undefined ? undefined : state.workflowAgents.get(agentId)?.run
      const owner = run === undefined ? undefined : laneTable.ofRun(run)
      return owner?.kind === "lane" ? owner.plan : state.accepted
    },
    workflowAgentPhase: (agentId) => state.workflowAgents.get(agentId)?.phaseTitle,
    delegatedRange: () =>
      state.accepted.kind === "planned" ? state.accepted.delegatedRange : NO_DELEGATED_RANGE,
    bandPosition: () => bandPositionText(state.accepted),
    takeHandbackNote: () => {
      const note = handbackNoteText(state.gate.handbackLines, state.accepted)
      state = dropHandbackLines(state)
      return note
    },
    handbackNotePending: () => state.gate.handbackLines.length > 0,
    pass: (event) => {
      switch (event.kind) {
        case "work-plan-called":
          state = holdCall(state, event)
          return []
        case "tool-finished": {
          const settled = settleCall(state, event)
          state = settled.state
          return settled.events
        }
        case "workflow-progress": {
          const ownedByLane = laneTable.ownsRun(event.progress.taskId)
          state = copyWorkflowProgress(state, event, ownedByLane)
          if (ownedByLane) {
            laneTable.progress(event)
          }
          return [event]
        }
        case "report":
          state = closeByReport(state, event)
          return [event]
        case "phase-result-called":
          state = markResultCaller(state, event.delegate)
          return []
        case "delegate-handed-back":
          state = handBack(state, event.delegate)
          return []
        case "workflow-started":
          state = startWorkflow(state, event.taskId)
          return laneTable.start(event)
        case "task-notified":
          state = finishWorkflow(state, event.taskId, {
            carried: laneTable.carriedTaskIdOfRun(event.taskId),
            owner: laneTable.ofRun(event.taskId),
          })
          return []
        case "request":
          laneTable.reset(state.workflowTasks, state.accepted)
          state = startRequest(state, event, laneTable.ownsRun)
          return [event]
        case "turn-started":
          state = startTurn(state)
          return [event]
        case "session-info":
          state = seeSessionInfo(state)
          return [event]
        case "turn-finished": {
          const finished = finishTurn(state)
          state = finished.state
          return [...finished.events, event]
        }
        default:
          return [event]
      }
    },
  }
}
