// `work_plan` の差し戻し（形の崩れ・フェーズの一足飛び）と、いまのワークプランの立ち位置。
// `phase_result` の `count` を受けたあとの `work_plan` は、委譲先のフェーズの範囲のフェーズの数をその `count` で確定する。
// 一足飛びは、同じ依頼の中で同じフェーズの並びのまま、済んだフェーズ（並びを平らにして数える）を1回で2つ以上増やした呼び出し。
// 一足飛びで越えたフェーズにはフェーズのまとめが無く、メインビューの中間レポートがそのフェーズだけ抜けるため。
// 飛ばしたフェーズ（`skippedPhases`）は、前に印なしに済んでいたフェーズを新しく入れる呼び出しと、メインが入れた印をまだ済んでいるフェーズから外す呼び出しも差し戻す。
//
// 判定の窓口は handler だけ（`WorkPlanReview.judge`・`WorkPlanReview.judgeResult`）。
// 委譲先の返却（`delegate-handed-back`）は本文を読まず、委譲ゲートと注記（`phase-result-called` を受けた委譲先かどうかで文が変わる）だけを立て、イベントは捨てる。
// ワークフロースクリプト（`Workflow`）の完了の知らせ（`workflow-started` で覚えた `taskId` の `task-notified`）も、返却と同じく委譲ゲートと注記を立てて捨てる。
// 覚えるワークプランは `nextWorkPlan` で畳んだ結果だけで、忘れる区切りも返却と `report` での進め方もここでは決めない。
// isolated の起動の走り出しは `lane-started` に変え、レーンの実行の写しと `phase_result` はそのレーンのワークプランだけを進める。
// レーンの返却をメインの返却の数（`returnedCount`）に混ぜると、メインの範囲の確定（`settleDelegatedRange`）がレーンの `count` で狂う。
//
// 差し戻したあと同じターンで受け付けた呼び出しが無いことも覚え、`report` の差し戻し（`ReportReview`）が `standing` で読む。
// ターンの区切りは `session-info`（ターンの頭に毎回届く）と `turn-finished`。
//
// `WorkPlanReview.pass` が `work-plan-called` を同じ呼び出しの `tool-finished` まで預かり、`isError`（差し戻したら true）に従って描くか捨てるかを決める。
// transcript から組み直すときも結果は残っているので、`pass` だけを通せば同じ並びになる。

import type { TaskId } from "../../../shared/session-driver/task-id.ts"
import type { DelegateReturn } from "../../../shared/session/delegate-return.ts"
import {
  laneOfRun,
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
import {
  type DelegatedRange,
  finishedPhaseCount,
  isMidWay,
  type LatestWorkPlan,
  NO_DELEGATED_RANGE,
  parseWorkPlanCall,
  phaseCount,
  finishedPhaseNames,
  type WorkPlan,
  type WorkPlanStanding,
  settleDelegatedRange,
  type WorkPlanCall,
} from "../../../shared/session/work-plan.ts"
import { hookedAgents } from "../../../shared/session/workflow-step.ts"
import {
  bandPositionText,
  delegatedRangeFromAnswer,
  handbackNoteText,
  PHASE_RESULT_MISSING_HANDBACK_LINE,
  RESULT_CALLED_HANDBACK_LINE,
  WORKFLOW_FINISHED_HANDBACK_LINE,
} from "./band-position.ts"
import type { IsolatedLaunch } from "./lane-launch.ts"
import { delegateReturnOf, parsePhaseResult, type PhaseResult } from "./phase-result.ts"
import { skipsPhase, writesReturnedSummary } from "./work-plan-advance-rule.ts"

export type WorkPlanVerdict =
  | { readonly kind: "accepted"; readonly plan: WorkPlan }
  | { readonly kind: "malformed" }
  | { readonly kind: "summary-missing" }
  | { readonly kind: "skipped-phase" }
  | { readonly kind: "closed-by-plan" }
  | { readonly kind: "skip-mark-late" }
  | { readonly kind: "skip-mark-dropped" }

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
  /**
   * `PreToolUse` から、`phase_result` の呼び出しの行き先を解く。呼んだ agent の写しの実行がレーンなら `lane` で、呼び出しの ID をそのレーンへ預ける。
   * 写しに無い agent は、レーンの実行が走っているあいだ agent ごとに1回だけ `retry`。ほかは `main`。
   */
  readonly routePhaseResult: (call: {
    readonly agentId?: string
    readonly toolUseId?: ToolUseId
  }) => PhaseResultRoute
  /** いまのワークプランの立ち位置（{@link WorkPlanStanding}）。 */
  readonly standing: () => WorkPlanStanding
  /** 返却が届いてから、メインの `work_plan` が受け付けられるまでのあいだ真。 */
  readonly gateRaised: () => boolean
  /** 受け付け済みのワークプランが無いあいだ真。差し戻されただけでは真のまま、`request` で真に戻る。 */
  readonly planMissing: () => boolean
  /** 受け付け済みのワークプラン（返却やワークフロースクリプトの写しで進めた位置を含む）。無ければ `none`。 */
  readonly latestPlan: () => LatestWorkPlan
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

type WorkPlanCalled = Extract<SessionEvent, { readonly kind: "work-plan-called" }>

type LaneStarted = Extract<SessionEvent, { readonly kind: "lane-started" }>

const MAIN_DESTINATION = { kind: "main" } as const

/** {@link WorkPlanReview} を1つ作る。セッション1つに1つ。 */
export function createWorkPlanReview(): WorkPlanReview {
  let accepted: LatestWorkPlan = { kind: "none" }
  let unansweredRejection = false
  let held: readonly WorkPlanCalled[] = []
  // 同じ依頼で最後に受けた `phase_result` のフェーズの数。
  let returnedCount: number | undefined = undefined
  // 直近の受け付けで `returnedCount` から確定した範囲。`judge` を通らない組み直しでは立たない。
  let confirmedRange: DelegatedRange | undefined = undefined
  let gateRaised = false
  // 直近の受け付けのあとに、まとめ（`summary`）つきの `phase_result` が帯を動かしたか。
  let summaryReturned = false
  let handbackLines: readonly string[] = []
  // `phase_result` の `skipped` で付いた飛ばしたフェーズの名前と、`phase_result` を呼んで次の返却をまだ返していない委譲先。
  let resultMarks: readonly string[] = []
  let resultCallers: ReadonlySet<string> = new Set()
  // 走り出して、完了の知らせがまだ届いていないワークフロースクリプト（`Workflow`）の `task_id`。
  let workflowTasks: ReadonlySet<TaskId> = new Set()
  // ワークフロースクリプトの写しで見えた agent の id と、その実行・いるフェーズの題。
  const workflowAgents = new Map<string, { readonly run: TaskId; readonly phaseTitle: string }>()
  // 走り出しを待つ isolated の起動、走り出したレーン、`routePhaseResult` がレーンへ預けた `phase_result` の呼び出し、打ち直させた agent。
  let launches: ReadonlyMap<ToolUseId, IsolatedLaunch> = new Map()
  let lanes: readonly LaneWorkPlan[] = []
  let laneCalls: ReadonlyMap<ToolUseId, Lane> = new Map()
  let retriedAgents: ReadonlySet<string> = new Set()

  /** `plan` の飛ばしたフェーズに、`phase_result` で付いた印のうち `plan` で済んでいるフェーズを足す。 */
  const withResultMarks = (plan: WorkPlan): WorkPlan => {
    const finished = finishedPhaseNames(plan)
    const kept = resultMarks.filter(
      (name) => finished.has(name) && !plan.skippedPhases.includes(name),
    )
    return kept.length === 0 ? plan : { ...plan, skippedPhases: [...plan.skippedPhases, ...kept] }
  }

  /**
   * 呼び出しの範囲を、受け付けたときに確定した範囲に置き換える。
   * `judge` を通らない組み直しでは、返した文（{@link delegatedRangeFromAnswer}）から読む。どちらも無ければそのまま。
   */
  const withConfirmedRange = (plan: WorkPlan, answer: string): WorkPlan => {
    const range = confirmedRange ?? delegatedRangeFromAnswer(answer)
    return range === undefined ? plan : { ...plan, delegatedRange: range }
  }

  const judgeSkipMarks = (plan: WorkPlan): WorkPlanVerdict | undefined => {
    if (accepted.kind !== "planned") {
      return undefined
    }
    const previous = accepted
    const finishedBefore = finishedPhaseNames(previous)
    const finishedNow = finishedPhaseNames(plan)
    if (
      plan.skippedPhases.some(
        (name) => finishedBefore.has(name) && !previous.skippedPhases.includes(name),
      )
    ) {
      return { kind: "skip-mark-late" }
    }
    const mainMarks = previous.skippedPhases.filter((name) => !resultMarks.includes(name))
    if (mainMarks.some((name) => finishedNow.has(name) && !plan.skippedPhases.includes(name))) {
      return { kind: "skip-mark-dropped" }
    }
    return undefined
  }

  const judgeWellFormed = (call: WorkPlanCall): WorkPlanVerdict => {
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
      !writesReturnedSummary(accepted, plan, summaryReturned)
    ) {
      return { kind: "summary-missing" }
    }
    if (accepted.kind === "planned" && skipsPhase(accepted, plan)) {
      return { kind: "skipped-phase" }
    }
    const skipMarkVerdict = judgeSkipMarks(plan)
    if (skipMarkVerdict !== undefined) {
      return skipMarkVerdict
    }
    const finishedNow = finishedPhaseNames(plan)
    resultMarks = resultMarks.filter((name) => finishedNow.has(name))
    confirmedRange = plan.delegatedRange
    accepted = nextWorkPlan(accepted, { kind: "work-plan", ...withResultMarks(plan) })
    gateRaised = false
    summaryReturned = false
    handbackLines = []
    return { kind: "accepted", plan }
  }

  const settle = (verdict: WorkPlanVerdict): WorkPlanVerdict => {
    unansweredRejection = verdict.kind !== "accepted"
    return verdict
  }

  /** レーンへ預けた `phase_result` を、そのレーンのワークプランで判定する。 */
  const judgeLaneResult = (
    { lane, plan }: LaneWorkPlan,
    result: PhaseResult,
  ): PhaseResultVerdict => {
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
    judge: (input) => {
      const call = parseWorkPlanCall(input)
      return settle(call === undefined ? { kind: "malformed" } : judgeWellFormed(call))
    },
    judgeResult: (input, toolUseId) => {
      const laneCall = toolUseId === undefined ? undefined : laneCalls.get(toolUseId)
      laneCalls = new Map([...laneCalls].filter(([called]) => called !== toolUseId))
      const result = parsePhaseResult(input)
      if (result === undefined) {
        return { kind: "malformed" }
      }
      const lane = laneCall === undefined ? undefined : laneOfRun(lanes, laneCall.run)
      if (lane !== undefined) {
        return judgeLaneResult(lane, result)
      }
      const { position } = result
      if (
        position.kind === "step" &&
        accepted.kind === "planned" &&
        !accepted.phaseIds.includes(position.step)
      ) {
        return { kind: "unknown-step" }
      }
      const handback = delegateReturnOf(result)
      if (accepted.kind === "planned" && isOutOfOrderReturn(accepted, handback)) {
        return { kind: "out-of-order" }
      }
      if (position.kind === "numbered") {
        returnedCount = position.count
      }
      const returned =
        accepted.kind === "planned" ? phaseFinishedByReturn(accepted, handback) : undefined
      if (returned?.kind !== "finished") {
        return {
          kind: "accepted",
          moved: false,
          handback,
          plan: accepted,
          destination: MAIN_DESTINATION,
        }
      }
      accepted = nextWorkPlan(accepted, { kind: "delegate-returned", handback })
      summaryReturned = handback.kind === "phase-done" && handback.summary !== ""
      if (handback.kind === "phase-skipped" && !resultMarks.includes(returned.phase.name)) {
        resultMarks = [...resultMarks, returned.phase.name]
      }
      return {
        kind: "accepted",
        moved: true,
        handback,
        plan: accepted,
        destination: MAIN_DESTINATION,
      }
    },
    holdLaunch: (toolUseId, launch) => {
      launches = new Map([...launches, [toolUseId, launch]])
    },
    routePhaseResult: ({ agentId, toolUseId }) => {
      const main = {
        kind: "main",
        phaseIds: accepted.kind === "planned" ? accepted.phaseIds : [],
      } as const
      if (agentId === undefined) {
        return main
      }
      const agent = workflowAgents.get(agentId)
      if (agent === undefined) {
        const laneRunning = lanes.some((entry) => workflowTasks.has(entry.lane.run))
        if (!laneRunning || retriedAgents.has(agentId)) {
          return main
        }
        retriedAgents = new Set([...retriedAgents, agentId])
        return { kind: "retry" }
      }
      const lane = laneOfRun(lanes, agent.run)
      if (lane === undefined || toolUseId === undefined) {
        return main
      }
      laneCalls = new Map([...laneCalls, [toolUseId, lane.lane]])
      return { kind: "lane", lane: lane.lane, phaseIds: lane.plan.phaseIds }
    },
    standing: () => {
      if (unansweredRejection) {
        return { kind: "rejected" }
      }
      return accepted.kind === "none"
        ? { kind: "none" }
        : {
            kind: "planned",
            remaining: phaseCount(accepted.phases) - finishedPhaseCount(accepted),
          }
    },
    gateRaised: () => gateRaised,
    planMissing: () => accepted.kind === "none",
    latestPlan: () => accepted,
    workflowAgentPhase: (agentId) => workflowAgents.get(agentId)?.phaseTitle,
    delegatedRange: () =>
      accepted.kind === "planned" ? accepted.delegatedRange : NO_DELEGATED_RANGE,
    bandPosition: () => bandPositionText(accepted),
    takeHandbackNote: () => {
      const note = handbackNoteText(handbackLines, accepted)
      handbackLines = []
      return note
    },
    handbackNotePending: () => handbackLines.length > 0,
    pass: (event) => {
      switch (event.kind) {
        case "work-plan-called":
          held = [...held, event]
          return []
        case "tool-finished": {
          const called = held.find((candidate) => candidate.toolUseId === event.toolUseId)
          if (called === undefined) {
            return [event]
          }
          held = held.filter((candidate) => candidate !== called)
          return event.isError
            ? [event]
            : [
                {
                  kind: "work-plan",
                  ...withConfirmedRange(withResultMarks(called.plan), event.content),
                },
                event,
              ]
        }
        case "workflow-progress": {
          const run = event.progress.taskId
          hookedAgents(event.progress).forEach((agent) => {
            workflowAgents.set(agent.agentId, { run, phaseTitle: agent.phaseTitle })
          })
          if (laneOfRun(lanes, run) === undefined) {
            accepted = nextWorkPlan(accepted, event)
          } else {
            lanes = nextLaneWorkPlans(lanes, event)
          }
          return [event]
        }
        case "report":
          accepted = nextWorkPlan(accepted, event)
          return [event]
        case "phase-result-called":
          resultCallers = new Set([...resultCallers, event.delegate])
          return []
        case "delegate-handed-back": {
          const resultCalled = resultCallers.has(event.delegate)
          resultCallers = new Set([...resultCallers].filter((caller) => caller !== event.delegate))
          if (accepted.kind === "planned") {
            gateRaised = true
            handbackLines = [
              ...handbackLines,
              resultCalled ? RESULT_CALLED_HANDBACK_LINE : PHASE_RESULT_MISSING_HANDBACK_LINE,
            ]
          }
          return []
        }
        case "workflow-started": {
          workflowTasks = new Set([...workflowTasks, event.taskId])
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
        }
        case "task-notified": {
          if (!workflowTasks.has(event.taskId)) {
            return []
          }
          workflowTasks = new Set([...workflowTasks].filter((taskId) => taskId !== event.taskId))
          if (accepted.kind === "planned") {
            gateRaised = true
            handbackLines = [...handbackLines, WORKFLOW_FINISHED_HANDBACK_LINE]
          }
          return []
        }
        case "request":
          accepted = nextWorkPlan(accepted, event)
          lanes = nextLaneWorkPlans(lanes, event)
          launches = new Map()
          laneCalls = new Map()
          retriedAgents = new Set()
          workflowTasks = new Set()
          returnedCount = undefined
          gateRaised = false
          summaryReturned = false
          handbackLines = []
          unansweredRejection = false
          resultMarks = []
          resultCallers = new Set()
          return [event]
        case "turn-started":
          returnedCount = undefined
          gateRaised = false
          summaryReturned = false
          handbackLines = []
          unansweredRejection = false
          return [event]
        case "session-info":
          unansweredRejection = false
          return [event]
        case "turn-finished": {
          unansweredRejection = false
          const unsettled = held.map(({ plan }): SessionEvent => ({ kind: "work-plan", ...plan }))
          held = []
          return [...unsettled, event]
        }
        default:
          return [event]
      }
    },
  }
}
