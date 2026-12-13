// 札「いまの作業」のロジック。
// tsukumo がいま何をしているかの語と、押すと開く依頼の手順の一覧を、見た目が受け取れる形まで畳んで返す。
//
// 範囲は依頼1つ（`useCurrentTurnSteps` が、最後の依頼より後のツールの記録から導く）。
// 要約は `summarizeToolInput` / `toolInputText` を使い、どの欄を読むかを2箇所で別に決めない。
//
// 開閉の状態はこの hook が1つだけ持ち、どの口から押しても同じ一覧が開く。
// 開閉は `usePopover` に任せ、閉じるたびに「すべて見る」を畳む。

import { useState, type RefCallback, type RefObject } from "react"

import { plainDateOfDateKey, type DateKey } from "../../../shared/diary/date-key.ts"
import type { DiaryWriting } from "../../../shared/diary/diary.ts"
import type { BackgroundTask } from "../../../shared/session-driver/background-task.ts"
import type { PendingAsk } from "../../../shared/session-driver/pending-ask.ts"
import type { LaneTaskId } from "../../../shared/session/lane.ts"
import { phaseDurationOf } from "../../../shared/session/phase-duration.ts"
import { reportDraftingOf, type ReportDrafting } from "../../../shared/session/turn-progress.ts"
import type { TurnStep, TurnStepList } from "../../../shared/session/turn-step.ts"
import {
  phaseLabel,
  PHASE_SPAN_NAMES,
  plannedPhaseNumber,
} from "../../../shared/session/work-plan-phase-number.ts"
import { currentPhaseOf, plannedPhasesOf } from "../../../shared/session/work-plan.ts"
import type { WorkflowRun, WorkflowRunAgent } from "../../../shared/session/workflow-run.ts"
import { formatMeasured } from "../../../shared/utils/elapsed-time.ts"
import { monthDayLabel } from "../../../shared/utils/month-day-label.ts"
import {
  LANE_STATUS_LOOK,
  laneCountedUntilOf,
  type LaneView,
  laneViewsOf,
} from "../../domain/lane-view.ts"
import { phaseDurationTextOf } from "../../domain/phase-duration-text.ts"
import { phaseMarkOf } from "../../domain/phase-mark.ts"
import { DEFAULT_CHARACTER_NAME } from "../../domain/portrait-appearance.ts"
import { toolInputText } from "../../domain/tool-summary.ts"
import { isTurnCounting, turnCountedUntil } from "../../domain/turn-elapsed.ts"
import type { WorkStripMark } from "../../domain/work-strip-mark.ts"
import { workflowAgentNameOf } from "../../domain/workflow-agent-name.ts"
import { workflowRunElapsedOf } from "../../domain/workflow-run-elapsed.ts"
import { usePopover } from "../../hooks/use-popover.ts"
import { useNowWhile } from "../../stores/clock.ts"
import { useCurrentTurnSteps } from "../../stores/current-turn-step-list.ts"
import { useInquiryJump } from "../../stores/inquiry-jump.ts"
import { navigateTo, useScreen } from "../../stores/screen.tsx"
import { useSession, useTurnRunning } from "../../stores/session.ts"
import { useTurnSelection } from "../../stores/turn-selection.ts"
import { WORK_WORD_LABEL, type CurrentWorkState } from "./current-work-state.ts"
import {
  backgroundSummaryLabel,
  currentWorkStepGroups,
  currentWorkStepLabel,
  toBackgroundListView,
  truncateForDisplay,
  type CurrentWorkBackgroundList,
  type CurrentWorkStepGroup,
} from "./current-work-step.ts"

/** 閉じている間に出す手順の件数（これより多いと「すべて見る」の口が出る）。 */
const MAX_COLLAPSED_STEPS = 5

/**
 * 札に出す今のフェーズ（`.current-work-phase`）。作業中・答え待ちで、その依頼にワークプランがあるときだけ `shown`。
 * 字は「2/4 フェーズの名前」、全部のフェーズを終えていれば「済」。
 */
type CurrentWorkPhase =
  | { readonly kind: "none" }
  | { readonly kind: "shown"; readonly label: string }

/** 一覧の頭のフェーズの並び1つ。印は済んだフェーズが「✓」、ほかは群の中の番号（フェーズの数が決まる前のフェーズは「…」）。 */
export type CurrentWorkPlanPhase = {
  readonly key: string
  readonly mark: string
  readonly name: string
  readonly state: "done" | "current" | "upcoming"
  /** 済んだフェーズのうち飛ばしたフェーズ。`state` は `done` のまま。 */
  readonly skipped: boolean
}

/**
 * 一覧の頭のフェーズのグループ1つ（前・本・後）。`name` は「前」「本」「後」で、範囲が無い依頼の並び全体の群は空の文字列。
 * `current` は今のフェーズがその群にあるか。
 */
export type CurrentWorkPlanSpan = {
  readonly key: string
  readonly name: string
  readonly current: boolean
  readonly phases: readonly CurrentWorkPlanPhase[]
}

/** レーンのフェーズ1つ。`duration` は済んだフェーズの所要と今のフェーズの経過、`role` は今のフェーズで走るエージェントの名札（ほかは空）。 */
export type CurrentWorkLanePhase = {
  readonly key: string
  readonly name: string
  readonly state: "done" | "current" | "upcoming"
  readonly skipped: boolean
  readonly duration: string
  readonly role: string
}

/** 一覧のレーン1本。見出し（状態の印・タスク ID・題・経過）と、そのレーンのワークプランのフェーズの並び。 */
export type CurrentWorkLane = {
  readonly key: string
  readonly taskId: LaneTaskId
  readonly title: string
  readonly mark: WorkStripMark
  readonly statusLabel: string
  readonly elapsed: string
  readonly phases: readonly CurrentWorkLanePhase[]
}

/**
 * 一覧の頭のワークプラン。その依頼にワークプランがあれば、状態の語に関わらず出す。
 * レーンのある依頼は、メインの並びの代わりにレーンを開始の順に縦に重ねる（`lanes`）。
 */
type CurrentWorkPlan =
  | { readonly kind: "none" }
  | {
      readonly kind: "planned"
      /** 「この依頼のワークプラン」（ターンが走っていなければ「前の依頼のワークプラン」）。 */
      readonly headingLabel: string
      readonly spans: readonly CurrentWorkPlanSpan[]
    }
  | {
      readonly kind: "lanes"
      /** 「この依頼のレーン」（ターンが走っていなければ「前の依頼のレーン」）。 */
      readonly headingLabel: string
      readonly lanes: readonly CurrentWorkLane[]
    }

/**
 * 実行中の手順があるかどうかと、札の要約にも出すか（`pending` / `running` のときだけ）。
 *
 * - `none`: 実行中の手順が無い
 * - `silent`: 実行中の手順はあるが札に要約を出さない（`idle` / `background` / `stopped`）
 * - `shown`: 実行中の手順があり、札にも要約を出す（`pending` / `running`）
 */
type CurrentWorkRunningStep =
  | { readonly kind: "none" }
  | { readonly kind: "silent"; readonly toolName: string; readonly fullText: string }
  | {
      readonly kind: "shown"
      readonly toolName: string
      readonly fullText: string
      readonly summaryLabel: string
    }

/**
 * 札に出す要約（`.current-work-summary`）。
 * 答え待ちで先頭の答え待ちが質問なら、実行中の手順の要約より質問の要約を優先する。
 * 許可要求の答え待ちは実行中の手順の要約に従う。
 */
type CurrentWorkSummary =
  | { readonly kind: "none" }
  | { readonly kind: "text"; readonly label: string }

type PendingQuestion = Extract<PendingAsk, { readonly kind: "question" }>

/** 札の要約で、手順の要約より先に出すもの（日記を書いている・質問を待っている）。 */
type SummaryLead =
  | { readonly kind: "diary"; readonly date: DateKey }
  | { readonly kind: "question"; readonly ask: PendingQuestion }
  | { readonly kind: "none" }

/** 「手順をすべて見る」の口。{@link MAX_COLLAPSED_STEPS} 件以下なら出さない（`fixed`）。 */
type CurrentWorkToggleAll =
  | { readonly kind: "fixed" }
  | { readonly kind: "expandable"; readonly label: string }

/**
 * 依頼の手順の一覧が取りうる3つの状態:
 *
 * - `no-request`: 依頼が一度も無い（「まだ依頼が無い」）
 * - `empty`: 依頼はあるが、この依頼ではまだツールを使っていない
 * - `steps`: 手順が1件以上ある
 */
type CurrentWorkStepList =
  | { readonly kind: "no-request" }
  | { readonly kind: "empty" }
  | {
      readonly kind: "steps"
      /** 「この依頼での手順」（ターンが走っていなければ「前の依頼での手順」）。 */
      readonly headingLabel: string
      /** 閉じている間は新しい5件、開いていれば全件（{@link expanded}）を、フェーズで区切ったもの。 */
      readonly groups: readonly CurrentWorkStepGroup[]
      readonly expanded: boolean
      readonly onToggleExpanded: () => void
      readonly toggleAll: CurrentWorkToggleAll
    }

/**
 * 一覧の見出しの下に出す、答えの場所への口。
 * 答え待ち（許可要求・質問）のときだけ「お伺いへ」を出し、押すとメインビューのお伺いのカードへ連れていく。
 */
type CurrentWorkPendingHint =
  | { readonly kind: "none" }
  | { readonly kind: "inquiry"; readonly onGoToInquiry: () => void }

export type CurrentWork = {
  readonly state: CurrentWorkState
  readonly wordLabel: string
  /** 印（○ / ●）。依頼待ちは中抜きだが、雑談中の依頼待ちだけ埋める（{@link chatIdle}）。 */
  readonly mark: "○" | "●"
  /**
   * 雑談中の依頼待ちか。
   * true のときだけ `wordLabel` が「<名前> とおしゃべり中」になり、印と字の色が `--accent` に変わる（CSS の `[data-chat-idle="true"]`）。
   */
  readonly chatIdle: boolean
  readonly pendingHint: CurrentWorkPendingHint
  /** 札の今のフェーズ（{@link CurrentWorkPhase}）。要約とは別の欄で、要約の判定には関わらない。 */
  readonly phase: CurrentWorkPhase
  /** 札の要約（{@link CurrentWorkSummary}）。答え待ちの質問はこれで実行中の手順を覆う。 */
  readonly summary: CurrentWorkSummary
  readonly runningStep: CurrentWorkRunningStep
  readonly backgroundList: CurrentWorkBackgroundList
  readonly plan: CurrentWorkPlan
  readonly stepList: CurrentWorkStepList
  readonly open: boolean
  readonly onToggle: () => void
  /** 一覧を閉じる(フォーカスは動かさない)。 */
  readonly onClose: () => void
  /**
   * 開くボタンの `<button>` を預ける口（Esc で閉じたときのフォーカスの戻り先）。
   * 付いている口を全部集め、Esc のときは全部へ `.focus()` を呼ぶ（見えていない口は `display: none` で効かない）。
   */
  readonly toggleRef: RefCallback<HTMLButtonElement>
}

/** `boundaryRef` の箱の外を押すと一覧を閉じる。 */
export function useCurrentWork(boundaryRef: RefObject<HTMLElement | null>): CurrentWork {
  const endedReason = useSession((session) => session.state.endedReason)
  const pending = useSession((session) => session.state.pending)
  const turnInProgress = useTurnRunning()
  const turnStepList = useCurrentTurnSteps()
  const backgroundTasks = useSession((session) => session.state.backgroundTasks)
  const diaryWriting = useSession((session) => session.state.diaryWriting)
  const reportDrafting = useSession((session) => reportDraftingOf(session.state.sdkTurn))
  const chatMode = useSession((session) => session.state.chatMode)
  const characterName = useSession((session) => session.state.character?.name)
  const turn = useSession((session) => session.state.turn)
  const workflowRuns = useSession((session) => session.state.workflowRuns)
  const screen = useScreen()
  const { activeTurnId, newestTurnId, selectTurn } = useTurnSelection()
  const requestInquiryJump = useInquiryJump((state) => state.requestJump)

  const [expanded, setExpanded] = useState(false)
  const { open, onToggle, close, toggleRef } = usePopover({
    rootRef: boundaryRef,
    onReset: () => setExpanded(false),
  })
  const laneViews =
    turnStepList.kind === "turn"
      ? laneViewsOf(turnStepList.lanes, turnStepList.plan, backgroundTasks)
      : []
  const now = useNowWhile(
    open && laneViews.length > 0 && isTurnCounting(turn, backgroundTasks.length),
  )

  function onToggleExpanded(): void {
    setExpanded((wasExpanded) => !wasExpanded)
  }

  // お伺いへ。一覧を閉じ、ほかの画面を見ていれば会話の画面へ戻し、過去のやり取りを見ていれば最新へ戻してから、メインビューのお伺いのカードまでスクロールさせる。
  function onGoToInquiry(): void {
    close()
    if (screen !== "conversation") {
      navigateTo("conversation")
    }
    if (newestTurnId !== undefined && activeTurnId !== newestTurnId) {
      selectTurn(newestTurnId)
    }
    requestInquiryJump({ focus: false })
  }

  const sessionEnded = endedReason !== undefined
  const firstPending = pending[0]

  const state: CurrentWorkState = sessionEnded
    ? "stopped"
    : firstPending !== undefined
      ? "pending"
      : turnInProgress
        ? "running"
        : diaryWriting.kind === "writing"
          ? "diary"
          : backgroundTasks.length > 0
            ? "background"
            : "idle"

  // 雑談中の依頼待ちだけ「<名前> とおしゃべり中」に変える。
  // 答え待ち・作業中・止まっているは、雑談中でもそのまま意味を持つ語なので変えない。
  const chatIdle = state === "idle" && chatMode

  const runningStep = toRunningStepView(turnStepList, state)

  return {
    state,
    wordLabel: chatIdle
      ? `${characterName ?? DEFAULT_CHARACTER_NAME} とおしゃべり中`
      : WORK_WORD_LABEL[state],
    mark: state === "idle" && !chatIdle ? "○" : "●",
    chatIdle,
    pendingHint: toPendingHintView(state, onGoToInquiry),
    phase: toPhaseView(turnStepList, state),
    summary: toSummaryView(
      state,
      summaryLeadOf(state, pending, diaryWriting),
      runningStep,
      backgroundTasks,
      reportDrafting,
    ),
    runningStep,
    backgroundList: toBackgroundListView(
      backgroundTasks.filter((task) => !laneViews.some((view) => view.lane.run === task.taskId)),
    ),
    plan:
      laneViews.length > 0
        ? toLanePlanView(laneViews, {
            workflowRuns,
            countedUntil: turnCountedUntil(turn, backgroundTasks.length, now),
            turnInProgress,
          })
        : toPlanView(turnStepList, turnInProgress),
    stepList: toStepListView(turnStepList, { turnInProgress, expanded, onToggleExpanded }),
    open,
    onToggle,
    onClose: close,
    toggleRef,
  }
}

/** {@link CurrentWorkRunningStep} を組み立てる。「札に要約も出すか」はここで決める。 */
function toRunningStepView(
  turnStepList: TurnStepList,
  state: CurrentWorkState,
): CurrentWorkRunningStep {
  const latestRunning =
    turnStepList.kind === "turn" ? turnStepList.steps.findLast(isRunningStep) : undefined
  if (latestRunning === undefined) {
    return { kind: "none" }
  }

  const toolName = latestRunning.name
  const fullText = truncateForDisplay(toolInputText(latestRunning.name, latestRunning.input))

  return state === "pending" || state === "running"
    ? { kind: "shown", toolName, fullText, summaryLabel: currentWorkStepLabel(latestRunning) }
    : { kind: "silent", toolName, fullText }
}

function isRunningStep(step: TurnStep): boolean {
  return step.status.kind === "running"
}

function toPhaseView(turnStepList: TurnStepList, state: CurrentWorkState): CurrentWorkPhase {
  if (turnStepList.kind !== "turn" || (state !== "running" && state !== "pending")) {
    return { kind: "none" }
  }
  const { plan } = turnStepList
  if (plan.kind === "none") {
    return { kind: "none" }
  }
  const phase = currentPhaseOf(plan)
  return { kind: "shown", label: phase.kind === "phase" ? phaseLabel(phase) : "済" }
}

function toPlanView(turnStepList: TurnStepList, turnInProgress: boolean): CurrentWorkPlan {
  if (turnStepList.kind !== "turn" || turnStepList.plan.kind === "none") {
    return { kind: "none" }
  }
  const { plan } = turnStepList
  const phases = plannedPhasesOf(plan).map((phase) => {
    const number = plannedPhaseNumber(plan, phase)
    const view: CurrentWorkPlanPhase = {
      key: String(phase.index),
      mark: phaseMarkOf(plan, phase),
      name: phase.name,
      state: phase.state,
      skipped: phase.skipped,
    }
    return { number, view }
  })
  // フェーズの数が決まる前のフェーズ（番号を持たない）は、前の群に続けて並べる
  const spans = phases.reduce<readonly CurrentWorkPlanSpan[]>((built, { number, view }) => {
    const last = built.at(-1)
    const name = number.kind === "numbered" ? PHASE_SPAN_NAMES[number.span] : (last?.name ?? "")
    const current = view.state === "current"
    if (last !== undefined && last.name === name) {
      return [
        ...built.slice(0, -1),
        { ...last, current: last.current || current, phases: [...last.phases, view] },
      ]
    }
    return [...built, { key: view.key, name, current, phases: [view] }]
  }, [])
  return {
    kind: "planned",
    headingLabel: turnInProgress ? "この依頼のワークプラン" : "前の依頼のワークプラン",
    spans,
  }
}

/**
 * レーンを開始の順に並べる。所要は {@link laneCountedUntilOf} で閉じ、レーンの経過はその実行のエージェントから求める。
 * 済んだ（マージした）レーンは、全部のフェーズを済みにする。
 */
function toLanePlanView(
  views: readonly LaneView[],
  options: {
    readonly workflowRuns: readonly WorkflowRun[]
    readonly countedUntil: number
    readonly turnInProgress: boolean
  },
): CurrentWorkPlan {
  const { workflowRuns, countedUntil } = options
  return {
    kind: "lanes",
    headingLabel: options.turnInProgress ? "この依頼のレーン" : "前の依頼のレーン",
    lanes: views.map((view): CurrentWorkLane => {
      const run = workflowRuns.find((candidate) => candidate.taskId === view.lane.run)
      const agents = run?.agents ?? []
      const elapsed =
        run === undefined ? { kind: "unknown" as const } : workflowRunElapsedOf(run, countedUntil)
      const durationOf = phaseDurationOf(view.trail, {
        kind: "stamped",
        at: run === undefined ? countedUntil : laneCountedUntilOf(view, run, countedUntil),
      })
      const look = LANE_STATUS_LOOK[view.status]
      return {
        key: view.lane.taskId,
        taskId: view.lane.taskId,
        title: view.title,
        mark: look.mark,
        statusLabel: look.label,
        elapsed: elapsed.kind === "known" ? formatMeasured(elapsed) : "",
        phases: plannedPhasesOf(view.plan).map((phase) => {
          const state = view.status === "merged" ? "done" : phase.state
          return {
            key: phase.key,
            name: phase.name,
            state,
            skipped: phase.skipped,
            duration: phaseDurationTextOf({ ...phase, state, duration: durationOf(phase.key) }),
            role: state === "current" ? roleOf(agents, view.plan.phaseIds, phase.index) : "",
          }
        }),
      }
    }),
  }
}

/**
 * そのフェーズを受け持つエージェントの名札。エージェントは自分のフェーズから、次にエージェントが載るフェーズの手前までを受け持つので、
 * そのフェーズかそれより前で最も近いフェーズに載ったエージェントのうち、走っているものを優先し、無ければ最後のもの。
 */
function roleOf(
  agents: readonly WorkflowRunAgent[],
  phaseIds: readonly string[],
  phaseIndex: number,
): string {
  const reaching = agents.filter((agent) => {
    const position = phaseIds.indexOf(agent.phaseTitle)
    return position >= 0 && position <= phaseIndex
  })
  const nearest = Math.max(...reaching.map((agent) => phaseIds.indexOf(agent.phaseTitle)))
  const assigned = reaching.filter((agent) => phaseIds.indexOf(agent.phaseTitle) === nearest)
  const agent =
    assigned.findLast(
      (candidate) => candidate.state === "start" || candidate.state === "progress",
    ) ?? assigned.at(-1)
  return agent === undefined ? "" : workflowAgentNameOf(agent)
}

function summaryLeadOf(
  state: CurrentWorkState,
  pending: readonly PendingAsk[],
  diaryWriting: DiaryWriting,
): SummaryLead {
  if (state === "diary" && diaryWriting.kind === "writing") {
    return { kind: "diary", date: diaryWriting.date }
  }
  const [first] = pending
  if (state === "pending" && first?.kind === "question") {
    return { kind: "question", ask: first }
  }
  return { kind: "none" }
}

/**
 * {@link CurrentWorkSummary} を組み立てる。
 * 答え待ちの先頭が質問なら、実行中の手順の要約より質問の要約を優先する。
 * バックグラウンドで作業中ならバックグラウンドタスクの要約、振り返り中は「<日付>の日記を書いています」を出す。
 * メインが `report` の引数を書いている途中（{@link ReportDrafting}）は、実行中の手順の要約より優先する。
 */
function toSummaryView(
  state: CurrentWorkState,
  lead: SummaryLead,
  runningStep: CurrentWorkRunningStep,
  backgroundTasks: readonly BackgroundTask[],
  reportDrafting: ReportDrafting,
): CurrentWorkSummary {
  if (lead.kind === "diary") {
    return {
      kind: "text",
      label: `${monthDayLabel(plainDateOfDateKey(lead.date))}の日記を書いています`,
    }
  }
  if (state === "background") {
    const label = backgroundSummaryLabel(backgroundTasks)
    return label === undefined ? { kind: "none" } : { kind: "text", label }
  }
  if (lead.kind === "question") {
    const label = questionSummaryLabel(lead.ask)
    if (label !== undefined) {
      return { kind: "text", label }
    }
  }
  if (reportDrafting.kind === "drafting") {
    return { kind: "text", label: "レポートを書いています" }
  }
  return runningStep.kind === "shown"
    ? { kind: "text", label: runningStep.summaryLabel }
    : { kind: "none" }
}

/**
 * 質問の要約。1問目の `header` をそのまま使う。
 * `AskUserQuestion` の入力の型（`node_modules/@anthropic-ai/claude-agent-sdk/sdk-tools.d.ts`）で「最大12字」と決まっているので、切り詰める必要が無い。
 * 2問以上あれば「ほか n問」を添える。
 */
function questionSummaryLabel(pending: PendingQuestion): string | undefined {
  const [first, ...rest] = pending.questions
  if (first === undefined) {
    return undefined
  }
  return rest.length > 0 ? `${first.header} ほか${String(rest.length)}問` : first.header
}

function toPendingHintView(
  state: CurrentWorkState,
  onGoToInquiry: () => void,
): CurrentWorkPendingHint {
  return state === "pending" ? { kind: "inquiry", onGoToInquiry } : { kind: "none" }
}

function toStepListView(
  turnStepList: TurnStepList,
  options: {
    readonly turnInProgress: boolean
    readonly expanded: boolean
    readonly onToggleExpanded: () => void
  },
): CurrentWorkStepList {
  if (turnStepList.kind === "no-request") {
    return { kind: "no-request" }
  }
  if (turnStepList.steps.length === 0) {
    return { kind: "empty" }
  }

  const { steps } = turnStepList
  const { expanded, onToggleExpanded, turnInProgress } = options
  const visibleSteps = expanded ? steps : steps.slice(-MAX_COLLAPSED_STEPS)

  return {
    kind: "steps",
    headingLabel: turnInProgress ? "この依頼での手順" : "前の依頼での手順",
    groups: currentWorkStepGroups(visibleSteps),
    expanded,
    onToggleExpanded,
    toggleAll: toToggleAllView(steps, expanded),
  }
}

function toToggleAllView(steps: readonly TurnStep[], expanded: boolean): CurrentWorkToggleAll {
  if (steps.length <= MAX_COLLAPSED_STEPS) {
    return { kind: "fixed" }
  }
  if (expanded) {
    return { kind: "expandable", label: "新しい5件だけにする" }
  }

  const hiddenSteps = steps.slice(0, steps.length - MAX_COLLAPSED_STEPS)
  const hiddenFailureCount = hiddenSteps.filter((step) => step.status.kind === "failed").length
  const label =
    hiddenFailureCount > 0
      ? `手順をすべて見る（全 ${String(steps.length)} 件・失敗 ${String(hiddenFailureCount)}）`
      : `手順をすべて見る（全 ${String(steps.length)} 件）`
  return { kind: "expandable", label }
}
