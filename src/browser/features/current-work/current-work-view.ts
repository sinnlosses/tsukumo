// 札「いまの作業」の状態を、見た目が受け取れる形へ畳む純粋な導出と、その戻りの型。
//
// 要約は `summarizeToolInput` / `toolInputText` を使い、どの欄を読むかを2箇所で別に決めない。

import { plainDateOfDateKey, type DateKey } from "../../../shared/diary/date-key.ts"
import type { DiaryWriting } from "../../../shared/diary/diary.ts"
import type { BackgroundTask } from "../../../shared/session-driver/background-task.ts"
import type { PendingAsk } from "../../../shared/session-driver/pending-ask.ts"
import { toolInputText } from "../../../shared/session-driver/tool-summary.ts"
import { phaseMarkOf } from "../../../shared/session/phase-mark.ts"
import type { ReportDrafting } from "../../../shared/session/turn-progress.ts"
import {
  phaseLabel,
  PHASE_SPAN_NAMES,
  plannedPhaseNumber,
} from "../../../shared/session/work-plan-phase-number.ts"
import { currentPhaseOf, plannedPhasesOf } from "../../../shared/session/work-plan.ts"
import { monthDayLabel } from "../../../shared/utils/month-day-label.ts"
import type { TurnStep, TurnStepList } from "../../domain/turn-step.ts"
import type { CurrentWorkLane } from "./current-work-lane.ts"
import type { CurrentWorkState } from "./current-work-state.ts"
import {
  backgroundSummaryLabel,
  currentWorkStepGroups,
  currentWorkStepLabel,
  truncateForDisplay,
  type CurrentWorkStepGroup,
} from "./current-work-step.ts"

/** 閉じている間に出す手順の件数（これより多いと「すべて見る」の口が出る）。 */
const MAX_COLLAPSED_STEPS = 5

/**
 * 札に出す今のフェーズ（`.current-work-phase`）。作業中・答え待ちで、その依頼にワークプランがあるときだけ `shown`。
 * 字は「2/4 フェーズの名前」、全部のフェーズを終えていれば「済」。
 */
export type CurrentWorkPhase =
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

/**
 * 一覧の頭のワークプラン。その依頼にワークプランがあれば、状態の語に関わらず出す。
 * レーンのある依頼は、メインの並びの代わりにレーンを開始の順に縦に重ねる（`lanes`）。
 */
export type CurrentWorkPlan =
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
export type CurrentWorkRunningStep =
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
export type CurrentWorkSummary =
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
export type CurrentWorkStepList =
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
export type CurrentWorkPendingHint =
  | { readonly kind: "none" }
  | { readonly kind: "inquiry"; readonly onGoToInquiry: () => void }

/** {@link CurrentWorkRunningStep} を組み立てる。「札に要約も出すか」はここで決める。 */
export function toRunningStepView(
  turnStepList: TurnStepList,
  state: CurrentWorkState,
  cwd?: string,
): CurrentWorkRunningStep {
  const latestRunning =
    turnStepList.kind === "turn" ? turnStepList.steps.findLast(isRunningStep) : undefined
  if (latestRunning === undefined) {
    return { kind: "none" }
  }

  const toolName = latestRunning.name
  const fullText = truncateForDisplay(toolInputText(latestRunning.name, latestRunning.input))

  return state === "pending" || state === "running"
    ? { kind: "shown", toolName, fullText, summaryLabel: currentWorkStepLabel(latestRunning, cwd) }
    : { kind: "silent", toolName, fullText }
}

export function toPhaseView(turnStepList: TurnStepList, state: CurrentWorkState): CurrentWorkPhase {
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

export function toPlanView(turnStepList: TurnStepList, turnInProgress: boolean): CurrentWorkPlan {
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

export function summaryLeadOf(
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
export function toSummaryView(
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

export function toPendingHintView(
  state: CurrentWorkState,
  onGoToInquiry: () => void,
): CurrentWorkPendingHint {
  return state === "pending" ? { kind: "inquiry", onGoToInquiry } : { kind: "none" }
}

export function toStepListView(
  turnStepList: TurnStepList,
  options: {
    readonly turnInProgress: boolean
    readonly expanded: boolean
    readonly onToggleExpanded: () => void
    readonly cwd?: string
  },
): CurrentWorkStepList {
  if (turnStepList.kind === "no-request") {
    return { kind: "no-request" }
  }
  if (turnStepList.steps.length === 0) {
    return { kind: "empty" }
  }

  const { steps } = turnStepList
  const { expanded, onToggleExpanded, turnInProgress, cwd } = options
  const visibleSteps = expanded ? steps : steps.slice(-MAX_COLLAPSED_STEPS)

  return {
    kind: "steps",
    headingLabel: turnInProgress ? "この依頼での手順" : "前の依頼での手順",
    groups: currentWorkStepGroups(visibleSteps, cwd),
    expanded,
    onToggleExpanded,
    toggleAll: toToggleAllView(steps, expanded),
  }
}

function isRunningStep(step: TurnStep): boolean {
  return step.status.kind === "running"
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
