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
//
// 差し戻したあと同じターンで受け付けた呼び出しが無いことも覚え、`report` の差し戻し（`ReportReview`）が `standing` で読む。
// ターンの区切りは `session-info`（ターンの頭に毎回届く）と `turn-finished`。
//
// `WorkPlanReview.pass` が `work-plan-called` を同じ呼び出しの `tool-finished` まで預かり、`isError`（差し戻したら true）に従って描くか捨てるかを決める。
// transcript から組み直すときも結果は残っているので、`pass` だけを通せば同じ並びになる。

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
  carriedLaneFinishedHandbackLine,
  delegatedRangeFromAnswer,
  handbackNoteText,
  laneFinishedHandbackLine,
  PHASE_RESULT_MISSING_HANDBACK_LINE,
  RESULT_CALLED_HANDBACK_LINE,
  WORKFLOW_FINISHED_HANDBACK_LINE,
} from "./band-position.ts"
import type { IsolatedLaunch } from "./lane-launch.ts"
import { createLaneTable, type PhaseResultRoute, type PhaseResultVerdict } from "./lane-table.ts"
import { delegateReturnOf, parsePhaseResult } from "./phase-result.ts"
import { skipsPhase, writesReturnedSummary } from "./work-plan-advance-rule.ts"

export type WorkPlanVerdict =
  | { readonly kind: "accepted"; readonly plan: WorkPlan }
  | { readonly kind: "malformed" }
  | { readonly kind: "summary-missing" }
  | { readonly kind: "skipped-phase" }
  | { readonly kind: "closed-by-plan" }
  | { readonly kind: "skip-mark-late" }
  | { readonly kind: "carried-lane"; readonly taskIds: readonly string[] }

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

type WorkPlanCalled = Extract<SessionEvent, { readonly kind: "work-plan-called" }>

const MAIN_DESTINATION = { kind: "main" } as const

/** {@link WorkPlanReview} を1つ作る。セッション1つに1つ。 */
export function createWorkPlanReview(): WorkPlanReview {
  let accepted: LatestWorkPlan = { kind: "none" }
  let unansweredRejection = false
  // 直近の `judge` が差し戻した理由の名前。差し戻した呼び出しの `tool-finished` が取り出す。
  let refusalReason: WorkPlanVerdict["kind"] | undefined = undefined
  let held: readonly WorkPlanCalled[] = []
  // 同じ依頼で最後に受けた `phase_result` のフェーズの数。
  let returnedCount: number | undefined = undefined
  // 直近の受け付けで `returnedCount` から確定した範囲。`judge` を通らない組み直しでは立たない。
  let confirmedRange: DelegatedRange | undefined = undefined
  let gateRaised = false
  // 印を立てたレーンの返却のタスクの ID（印が下りるまで）。
  let gateLaneTaskIds: readonly string[] = []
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
  const laneTable = createLaneTable()
  // `phase_result` で `stopped` を申告した agent の id。
  const stoppedAgents = new Set<string>()

  /** `plan` の飛ばしたフェーズに、`phase_result` で付いた印のうち `plan` で済んでいるフェーズを足す。 */
  const withResultMarks = (plan: WorkPlan): WorkPlan => {
    const finished = finishedPhaseNames(plan)
    const kept = resultMarks.filter(
      (name) => finished.has(name) && !plan.skippedPhases.includes(name),
    )
    return kept.length === 0 ? plan : { ...plan, skippedPhases: [...plan.skippedPhases, ...kept] }
  }

  /** `plan` の飛ばしたフェーズに、前に受け付けた飛ばしたフェーズのうち `plan` で済んでいるものを足す。 */
  const withPreviousMarks = (plan: WorkPlan): WorkPlan => {
    if (accepted.kind !== "planned") {
      return plan
    }
    const finished = finishedPhaseNames(plan)
    const kept = accepted.skippedPhases.filter(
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
    if (
      plan.skippedPhases.some(
        (name) => finishedBefore.has(name) && !previous.skippedPhases.includes(name),
      )
    ) {
      return { kind: "skip-mark-late" }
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
    const carried = laneTable
      .carriedUnsettledTaskIds(workflowTasks)
      .filter((taskId) => call.plan.phaseIds.includes(taskId))
    if (carried.length > 0) {
      return { kind: "carried-lane", taskIds: carried }
    }
    const merged = withPreviousMarks(plan)
    const finishedNow = finishedPhaseNames(merged)
    resultMarks = resultMarks.filter((name) => finishedNow.has(name))
    confirmedRange = merged.delegatedRange
    accepted = nextWorkPlan(accepted, { kind: "work-plan", ...withResultMarks(merged) })
    gateRaised = false
    gateLaneTaskIds = []
    summaryReturned = false
    handbackLines = []
    return { kind: "accepted", plan: merged }
  }

  const settle = (verdict: WorkPlanVerdict): WorkPlanVerdict => {
    unansweredRejection = verdict.kind !== "accepted"
    refusalReason = verdict.kind === "accepted" ? undefined : verdict.kind
    return verdict
  }

  return {
    judge: (input) => {
      const call = parseWorkPlanCall(input)
      return settle(call === undefined ? { kind: "malformed" } : judgeWellFormed(call))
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
    holdLaunch: laneTable.holdLaunch,
    runningLaneTaskIds: () => laneTable.runningTaskIds(workflowTasks),
    routePhaseResult: (call) => {
      if (call.agentId !== undefined && parsePhaseResult(call.toolInput)?.outcome === "stopped") {
        stoppedAgents.add(call.agentId)
      }
      return laneTable.route(call, {
        agentRun: call.agentId === undefined ? undefined : workflowAgents.get(call.agentId)?.run,
        runningRuns: workflowTasks,
        mainPhaseIds: accepted.kind === "planned" ? accepted.phaseIds : [],
      })
    },
    declaredStopped: (agentId) => stoppedAgents.has(agentId),
    standing: () => {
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
    gateRaised: () => gateRaised,
    gateLaneTaskIds: () => gateLaneTaskIds,
    planMissing: () => accepted.kind === "none",
    latestPlan: (agentId) => {
      const run = agentId === undefined ? undefined : workflowAgents.get(agentId)?.run
      const owner = run === undefined ? undefined : laneTable.ofRun(run)
      return owner?.kind === "lane" ? owner.plan : accepted
    },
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
          if (event.isError) {
            const reason = refusalReason
            refusalReason = undefined
            return reason === undefined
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
                ]
          }
          // `judge` を通らない組み直しでも、受け付けた plan を覚えて standing を同じにする。
          const planEvent = {
            kind: "work-plan",
            ...withConfirmedRange(withResultMarks(withPreviousMarks(called.plan)), event.content),
          } as const
          accepted = nextWorkPlan(accepted, planEvent)
          return [planEvent, event]
        }
        case "workflow-progress": {
          const run = event.progress.taskId
          hookedAgents(event.progress).forEach((agent) => {
            workflowAgents.set(agent.agentId, { run, phaseTitle: agent.phaseTitle })
          })
          if (laneTable.ownsRun(run)) {
            laneTable.progress(event)
          } else {
            accepted = nextWorkPlan(accepted, event)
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
          return laneTable.start(event)
        }
        case "task-notified": {
          if (!workflowTasks.has(event.taskId)) {
            return []
          }
          workflowTasks = new Set([...workflowTasks].filter((taskId) => taskId !== event.taskId))
          const carried = laneTable.carriedTaskIdOfRun(event.taskId)
          if (carried.kind === "carried") {
            handbackLines = [...handbackLines, carriedLaneFinishedHandbackLine(carried.taskId)]
            return []
          }
          if (accepted.kind === "planned") {
            const owner = laneTable.ofRun(event.taskId)
            gateRaised = true
            if (owner.kind === "lane") {
              gateLaneTaskIds = [...gateLaneTaskIds, owner.lane.taskId]
            }
            handbackLines = [
              ...handbackLines,
              owner.kind === "lane"
                ? laneFinishedHandbackLine(owner.lane.taskId)
                : WORKFLOW_FINISHED_HANDBACK_LINE,
            ]
          }
          return []
        }
        case "request":
          laneTable.reset(workflowTasks, accepted)
          accepted = nextWorkPlan(accepted, event)
          workflowTasks = new Set([...workflowTasks].filter((run) => laneTable.ownsRun(run)))
          returnedCount = undefined
          gateRaised = false
          gateLaneTaskIds = []
          summaryReturned = false
          handbackLines = []
          unansweredRejection = false
          resultMarks = []
          resultCallers = new Set()
          return [event]
        case "turn-started":
          returnedCount = undefined
          gateRaised = false
          gateLaneTaskIds = []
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
