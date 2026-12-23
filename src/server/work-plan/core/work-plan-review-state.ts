// `WorkPlanReview` の覚え（`WorkPlanReviewState`）と、イベントや呼び出しごとの遷移。どの遷移でどの覚えが戻るかはここで決まる。
// レーンの表は自分で可変な別の協力者なので覚えに入れず、遷移に要る問い合わせの答えは呼ぶ側が引数で渡す。

import type { TaskId } from "../../../shared/session-driver/task-id.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import type { ToolUseId } from "../../../shared/session/tool-use-id.ts"
import {
  isOutOfOrderReturn,
  nextWorkPlan,
  phaseFinishedByReturn,
} from "../../../shared/session/work-plan-fold.ts"
import {
  type DelegatedRange,
  finishedPhaseNames,
  type LatestWorkPlan,
  type WorkPlan,
} from "../../../shared/session/work-plan.ts"
import { hookedAgents } from "../../../shared/session/workflow-step.ts"
import {
  carriedLaneFinishedHandbackLine,
  delegatedRangeFromAnswer,
  laneFinishedHandbackLine,
  PHASE_RESULT_MISSING_HANDBACK_LINE,
  RESULT_CALLED_HANDBACK_LINE,
  WORKFLOW_FINISHED_HANDBACK_LINE,
} from "./band-position.ts"
import type { LaneTable, PhaseResultVerdict } from "./lane-table.ts"
import { delegateReturnOf, type PhaseResult } from "./phase-result.ts"

type WorkPlanCalled = Extract<SessionEvent, { readonly kind: "work-plan-called" }>
type ToolFinished = Extract<SessionEvent, { readonly kind: "tool-finished" }>
type WorkflowProgress = Extract<SessionEvent, { readonly kind: "workflow-progress" }>
type ReportDrawn = Extract<SessionEvent, { readonly kind: "report" }>
type Requested = Extract<SessionEvent, { readonly kind: "request" }>

export type WorkPlanVerdict =
  | { readonly kind: "accepted"; readonly plan: WorkPlan }
  | { readonly kind: "malformed" }
  | { readonly kind: "summary-missing" }
  | { readonly kind: "skipped-phase" }
  | { readonly kind: "closed-by-plan" }
  | { readonly kind: "skip-mark-late" }
  | { readonly kind: "carried-lane"; readonly taskIds: readonly string[] }

type RefusalReason = Exclude<WorkPlanVerdict["kind"], "accepted">

/** 返却が届いてから、メインの `work_plan` が受け付けられるまでの覚え。 */
type HandbackGate = {
  readonly raised: boolean
  /** 印を立てたレーンの返却のタスクの ID。 */
  readonly laneTaskIds: readonly string[]
  /** 直近の受け付けのあとに、まとめ（`summary`）つきの `phase_result` が帯を動かしたか。 */
  readonly summaryReturned: boolean
  readonly handbackLines: readonly string[]
}

export type WorkPlanReviewState = {
  readonly accepted: LatestWorkPlan
  readonly unansweredRejection: boolean
  /** 直近の `judge` が差し戻した理由の名前。差し戻した呼び出しの `tool-finished` が取り出す。 */
  readonly refusalReason?: RefusalReason
  /** 結果を待っている `work_plan` の呼び出し。 */
  readonly held: readonly WorkPlanCalled[]
  /** 同じ依頼で最後に受けた `phase_result` のフェーズの数。 */
  readonly returnedCount?: number
  /** 直近の受け付けで `returnedCount` から確定した範囲。`judge` を通らない組み直しでは立たない。 */
  readonly confirmedRange?: DelegatedRange
  readonly gate: HandbackGate
  /** `phase_result` の `skipped` で付いた飛ばしたフェーズの名前。 */
  readonly resultMarks: readonly string[]
  /** `phase_result` を呼んで次の返却をまだ返していない委譲先。 */
  readonly resultCallers: ReadonlySet<string>
  /** 走り出して、完了の知らせがまだ届いていないワークフロースクリプト（`Workflow`）の `task_id`。 */
  readonly workflowTasks: ReadonlySet<TaskId>
  /** ワークフロースクリプトの写しで見えた agent の id と、その実行・いるフェーズの題。 */
  readonly workflowAgents: ReadonlyMap<
    string,
    { readonly run: TaskId; readonly phaseTitle: string }
  >
  /** `phase_result` で `stopped` を申告した agent の id。 */
  readonly stoppedAgents: ReadonlySet<string>
}

const LOWERED_GATE = {
  raised: false,
  laneTaskIds: [],
  summaryReturned: false,
  handbackLines: [],
} as const satisfies HandbackGate

export const INITIAL_WORK_PLAN_REVIEW_STATE = {
  accepted: { kind: "none" },
  unansweredRejection: false,
  held: [],
  gate: LOWERED_GATE,
  resultMarks: [],
  resultCallers: new Set<string>(),
  workflowTasks: new Set<TaskId>(),
  workflowAgents: new Map(),
  stoppedAgents: new Set<string>(),
} as const satisfies WorkPlanReviewState

const MAIN_DESTINATION = { kind: "main" } as const

/** `plan` の飛ばしたフェーズに、前に受け付けた飛ばしたフェーズのうち `plan` で済んでいるものを足す。 */
export const withPreviousMarks = (state: WorkPlanReviewState, plan: WorkPlan): WorkPlan =>
  state.accepted.kind === "planned" ? withFinishedMarks(state.accepted.skippedPhases, plan) : plan

/** `plan` が、前に印なしに済んでいたフェーズを新しく飛ばしたフェーズに入れるか。 */
export const marksSkipLate = (state: WorkPlanReviewState, plan: WorkPlan): boolean => {
  const previous = state.accepted
  if (previous.kind !== "planned") {
    return false
  }
  const finishedBefore = finishedPhaseNames(previous)
  return plan.skippedPhases.some(
    (name) => finishedBefore.has(name) && !previous.skippedPhases.includes(name),
  )
}

/** `judge` の受け付け。`plan` は {@link withPreviousMarks} を通したもの。 */
export const acceptPlan = (state: WorkPlanReviewState, plan: WorkPlan): WorkPlanReviewState => {
  const finished = finishedPhaseNames(plan)
  const resultMarks = state.resultMarks.filter((name) => finished.has(name))
  return {
    ...state,
    resultMarks,
    confirmedRange: plan.delegatedRange,
    accepted: nextWorkPlan(state.accepted, {
      kind: "work-plan",
      ...withFinishedMarks(resultMarks, plan),
    }),
    gate: LOWERED_GATE,
  }
}

/** `judge` の判定の覚え。`refusalReason` は差し戻した理由の名前で、受け付けたら無し。 */
export const settleJudgement = (
  state: WorkPlanReviewState,
  refusalReason?: RefusalReason,
): WorkPlanReviewState => ({
  ...state,
  unansweredRejection: refusalReason !== undefined,
  refusalReason,
})

/** レーン宛てでない `phase_result` の判定と、そのあとの覚え。 */
export const returnPhaseResult = (
  state: WorkPlanReviewState,
  result: PhaseResult,
): { readonly state: WorkPlanReviewState; readonly verdict: PhaseResultVerdict } => {
  const { accepted } = state
  const { position } = result
  if (
    position.kind === "step" &&
    accepted.kind === "planned" &&
    !accepted.phaseIds.includes(position.step)
  ) {
    return { state, verdict: { kind: "unknown-step" } }
  }
  const handback = delegateReturnOf(result)
  if (accepted.kind === "planned" && isOutOfOrderReturn(accepted, handback)) {
    return { state, verdict: { kind: "out-of-order" } }
  }
  const counted = position.kind === "numbered" ? { ...state, returnedCount: position.count } : state
  const returned =
    accepted.kind === "planned" ? phaseFinishedByReturn(accepted, handback) : undefined
  if (returned?.kind !== "finished") {
    return {
      state: counted,
      verdict: {
        kind: "accepted",
        moved: false,
        handback,
        plan: accepted,
        destination: MAIN_DESTINATION,
      },
    }
  }
  const advanced = nextWorkPlan(accepted, { kind: "delegate-returned", handback })
  const marked =
    handback.kind === "phase-skipped" && !counted.resultMarks.includes(returned.phase.name)
  return {
    state: {
      ...counted,
      accepted: advanced,
      gate: {
        ...counted.gate,
        summaryReturned: handback.kind === "phase-done" && handback.summary !== "",
      },
      resultMarks: marked ? [...counted.resultMarks, returned.phase.name] : counted.resultMarks,
    },
    verdict: {
      kind: "accepted",
      moved: true,
      handback,
      plan: advanced,
      destination: MAIN_DESTINATION,
    },
  }
}

export const declareStopped = (
  state: WorkPlanReviewState,
  agentId: string,
): WorkPlanReviewState => ({
  ...state,
  stoppedAgents: new Set([...state.stoppedAgents, agentId]),
})

export const dropHandbackLines = (state: WorkPlanReviewState): WorkPlanReviewState => ({
  ...state,
  gate: { ...state.gate, handbackLines: [] },
})

export const holdCall = (
  state: WorkPlanReviewState,
  call: WorkPlanCalled,
): WorkPlanReviewState => ({ ...state, held: [...state.held, call] })

/** 呼び出しの結果。預かった呼び出しなら、差し戻しの記録かワークプランのイベントを添える。 */
export const settleCall = (
  state: WorkPlanReviewState,
  event: ToolFinished,
): { readonly state: WorkPlanReviewState; readonly events: readonly SessionEvent[] } => {
  const called = state.held.find((candidate) => candidate.toolUseId === event.toolUseId)
  if (called === undefined) {
    return { state, events: [event] }
  }
  const released = { ...state, held: state.held.filter((candidate) => candidate !== called) }
  if (event.isError) {
    const reason = state.refusalReason
    return {
      state: { ...released, refusalReason: undefined },
      events:
        reason === undefined
          ? [event]
          : [
              event,
              {
                kind: "gate-refused",
                source: "work-plan",
                reason,
                role: "main",
                mode: "reject",
              },
            ],
    }
  }
  // `judge` を通らない組み直しでも、受け付けた plan を覚えて standing を同じにする。
  const planEvent = {
    kind: "work-plan",
    ...withConfirmedRange(
      state,
      withFinishedMarks(state.resultMarks, withPreviousMarks(state, called.plan)),
      event.content,
    ),
  } as const
  return {
    state: { ...released, accepted: nextWorkPlan(state.accepted, planEvent) },
    events: [planEvent, event],
  }
}

/** ワークフロースクリプトの写し。レーンの実行の写し（`ownedByLane`）はメインのワークプランを進めない。 */
export const copyWorkflowProgress = (
  state: WorkPlanReviewState,
  event: WorkflowProgress,
  ownedByLane: boolean,
): WorkPlanReviewState => {
  const run = event.progress.taskId
  return {
    ...state,
    workflowAgents: new Map([
      ...state.workflowAgents,
      ...hookedAgents(event.progress).map(
        (agent) => [agent.agentId, { run, phaseTitle: agent.phaseTitle }] as const,
      ),
    ]),
    accepted: ownedByLane ? state.accepted : nextWorkPlan(state.accepted, event),
  }
}

export const closeByReport = (
  state: WorkPlanReviewState,
  event: ReportDrawn,
): WorkPlanReviewState => ({ ...state, accepted: nextWorkPlan(state.accepted, event) })

export const markResultCaller = (
  state: WorkPlanReviewState,
  delegate: ToolUseId,
): WorkPlanReviewState => ({
  ...state,
  resultCallers: new Set([...state.resultCallers, delegate]),
})

/** 委譲先の返却。ワークプランがあるときだけ、委譲ゲートと注記を立てる。 */
export const handBack = (state: WorkPlanReviewState, delegate: ToolUseId): WorkPlanReviewState => {
  const line = state.resultCallers.has(delegate)
    ? RESULT_CALLED_HANDBACK_LINE
    : PHASE_RESULT_MISSING_HANDBACK_LINE
  return {
    ...state,
    resultCallers: new Set([...state.resultCallers].filter((caller) => caller !== delegate)),
    gate:
      state.accepted.kind === "planned"
        ? { ...state.gate, raised: true, handbackLines: [...state.gate.handbackLines, line] }
        : state.gate,
  }
}

export const startWorkflow = (state: WorkPlanReviewState, taskId: TaskId): WorkPlanReviewState => ({
  ...state,
  workflowTasks: new Set([...state.workflowTasks, taskId]),
})

/**
 * ワークフロースクリプトの完了の知らせ。走り出しを覚えていない知らせは何も変えない。
 * 持ち越したレーンの知らせは注記だけを足し、ほかはワークプランがあるときだけ委譲ゲートと注記を立てる。
 */
export const finishWorkflow = (
  state: WorkPlanReviewState,
  taskId: TaskId,
  lane: {
    readonly carried: ReturnType<LaneTable["carriedTaskIdOfRun"]>
    readonly owner: ReturnType<LaneTable["ofRun"]>
  },
): WorkPlanReviewState => {
  if (!state.workflowTasks.has(taskId)) {
    return state
  }
  const finished = {
    ...state,
    workflowTasks: new Set([...state.workflowTasks].filter((running) => running !== taskId)),
  }
  const { carried, owner } = lane
  if (carried.kind === "carried") {
    return {
      ...finished,
      gate: {
        ...finished.gate,
        handbackLines: [
          ...finished.gate.handbackLines,
          carriedLaneFinishedHandbackLine(carried.taskId),
        ],
      },
    }
  }
  if (finished.accepted.kind !== "planned") {
    return finished
  }
  return {
    ...finished,
    gate: {
      ...finished.gate,
      raised: true,
      laneTaskIds:
        owner.kind === "lane"
          ? [...finished.gate.laneTaskIds, owner.lane.taskId]
          : finished.gate.laneTaskIds,
      handbackLines: [
        ...finished.gate.handbackLines,
        owner.kind === "lane"
          ? laneFinishedHandbackLine(owner.lane.taskId)
          : WORKFLOW_FINISHED_HANDBACK_LINE,
      ],
    },
  }
}

export const startTurn = (state: WorkPlanReviewState): WorkPlanReviewState => ({
  ...state,
  returnedCount: undefined,
  gate: LOWERED_GATE,
  unansweredRejection: false,
})

/** 新しい依頼。走っている実行は、レーンのもの（`ownsRun`）だけを覚えに残す。 */
export const startRequest = (
  state: WorkPlanReviewState,
  event: Requested,
  ownsRun: LaneTable["ownsRun"],
): WorkPlanReviewState => ({
  ...startTurn(state),
  accepted: nextWorkPlan(state.accepted, event),
  workflowTasks: new Set([...state.workflowTasks].filter((run) => ownsRun(run))),
  resultMarks: [],
  resultCallers: new Set(),
})

export const seeSessionInfo = (state: WorkPlanReviewState): WorkPlanReviewState => ({
  ...state,
  unansweredRejection: false,
})

/** ターンの終わり。結果の届かなかった呼び出しのワークプランのイベントを返して忘れる。 */
export const finishTurn = (
  state: WorkPlanReviewState,
): { readonly state: WorkPlanReviewState; readonly events: readonly SessionEvent[] } => ({
  state: { ...state, unansweredRejection: false, held: [] },
  events: state.held.map(({ plan }): SessionEvent => ({ kind: "work-plan", ...plan })),
})

/** `plan` の飛ばしたフェーズに、`marks` のうち `plan` で済んでいるフェーズを足す。 */
function withFinishedMarks(marks: readonly string[], plan: WorkPlan): WorkPlan {
  const finished = finishedPhaseNames(plan)
  const kept = marks.filter((name) => finished.has(name) && !plan.skippedPhases.includes(name))
  return kept.length === 0 ? plan : { ...plan, skippedPhases: [...plan.skippedPhases, ...kept] }
}

/**
 * 呼び出しの範囲を、受け付けたときに確定した範囲に置き換える。
 * `judge` を通らない組み直しでは、返した文（{@link delegatedRangeFromAnswer}）から読む。どちらも無ければそのまま。
 */
function withConfirmedRange(state: WorkPlanReviewState, plan: WorkPlan, answer: string): WorkPlan {
  const range = state.confirmedRange ?? delegatedRangeFromAnswer(answer)
  return range === undefined ? plan : { ...plan, delegatedRange: range }
}
