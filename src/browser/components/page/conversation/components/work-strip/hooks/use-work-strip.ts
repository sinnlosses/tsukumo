// `<WorkStrip>` のロジック。いちばん新しい依頼のワークプラン・走っている手順・答え待ち・再試行を、帯に出す形へ畳む。
// レーンのある依頼では、見出し・区間・目安の残りは出しているレーンのワークプランで、「手順」の詳細はレーンを並べて出しているレーンだけを開く。

import type { PhaseTimesView } from "../../../../../../../shared/report/report-phase-time.ts"
import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import { phaseDurations } from "../../../../../../../shared/session/phase-duration.ts"
import {
  currentPhaseOf,
  NO_DELEGATED_RANGE,
  plannedPhasesOf,
} from "../../../../../../../shared/session/work-plan.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import { finalPhaseTimesOf } from "../../../../../../domain/main-view/main-view-report-body.ts"
import {
  FINISHED_LABEL,
  turnCountedUntil,
  turnElapsedLabel,
  turnElapsedText,
} from "../../../../../../domain/turn-elapsed.ts"
import type { WorkStripMark } from "../../../../../../domain/work-strip-mark.ts"
import { useNowWhile } from "../../../../../../stores/clock.ts"
import { useMainViewTurns } from "../../../../../../stores/main-view-turn.ts"
import {
  readingLabelOf,
  readingSectionOf,
  useReadingSection,
} from "../../../../../../stores/reading-section.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { type PhaseRecap, phaseRecapsOf } from "../../../domain/phase-recap.ts"
import { mainRowShownOf, type ShownLane } from "../../../domain/shown-lane.ts"
import type { WorkStripResult } from "../../../domain/turn-result-mark.ts"
import { useLanePick } from "../../../stores/lane-pick.ts"
import { useWorkStripSteps } from "../../../stores/work-strip-step-list.ts"
import type { WorkStripSectioning } from "../domain/lane-diagram.ts"
import { type LanePickModel, lanePickModelOf } from "../domain/lane-pick-option.ts"
import { MAIN_ROW_ID } from "../domain/lane-section.ts"
import { laneStopReasonOf } from "../domain/lane-stop-reason.ts"
import { type RemainingEstimate, remainingEstimateOf } from "../domain/remaining-estimate.ts"
import { type LaneSettle, workStripStatusOf } from "../domain/work-strip-status.ts"
import {
  type WorkStripSteps,
  type WorkStripStepsLanes,
  workStripStepsOf,
} from "../domain/work-strip-step-list.ts"
import { type ShownPlan, useWorkStripSource } from "./use-work-strip-source.ts"

/**
 * 帯の頭のプルダウン。レーンを出していない依頼（レーンが無い・全部のレーンが決着した）は `none`。`onPick` はレーンを選んだとき（フェーズの詳細を閉じる）。
 */
export type WorkStripLanePick =
  | { readonly kind: "none" }
  | (Extract<LanePickModel, { readonly kind: "lanes" }> & {
      readonly onPick: (taskId: LaneTaskId) => void
    })

/**
 * 帯に出す形。`mark` は状態の印の形、`headLabel` はその右の見出し、`statement` は見出しの右の一文（作業中・バックグラウンドで作業中は空。止めたレーンを出しているあいだは止めた事情）。
 *
 * - `none`: 帯ごと出さない（本文が1つも無いまま閉じた依頼と、ワークプランも働きも無いとき）
 * - `working`: 中身が働くあいだ。送った直後から出す。見出しは今のフェーズの名前（ワークプランが届く前は「作業中」）
 * - `finished`: 中身がレポートに入れ替わったあと。状態の見出しの1行
 *
 * `result` は状態の印の状態。`working` は作業中・答え待ち・バックグラウンドで作業中（ターンが終わってバックグラウンドタスクだけ残る）、`finished` は完了・答え待ち・止めた・失敗。
 */
export type WorkStripModel =
  | { readonly kind: "none" }
  | {
      readonly kind: "working"
      readonly result: WorkStripResult
      /** 列を畳んでいるあいだの「いま: <節>」。出さないときは空。 */
      readonly readingLabel: string
      readonly mark: WorkStripMark
      readonly headLabel: string
      /** 狭い頭で `headLabel` が収まらないときに替える短い語。縮めないときは `headLabel` と同じ。 */
      readonly shortHeadLabel: string
      readonly statement: string
      readonly statementTone: "quiet" | "ng"
      /** 位置の右に出す目安の残り。出さないときは `none`。 */
      readonly estimate: RemainingEstimate
      readonly steps: WorkStripSteps
      readonly lanePick: WorkStripLanePick
    }
  | {
      readonly kind: "finished"
      readonly result: WorkStripResult
      readonly readingLabel: string
      readonly mark: WorkStripMark
      readonly headLabel: string
      readonly shortHeadLabel: string
      readonly statement: string
      readonly statementTone: "quiet" | "ng"
      readonly estimate: RemainingEstimate
      readonly steps: WorkStripSteps
      readonly lanePick: WorkStripLanePick
    }

const NO_PHASE_TIMES = { kind: "none" } as const satisfies PhaseTimesView

const NO_ESTIMATE = { kind: "none" } as const satisfies RemainingEstimate

const NO_RECAPS = new Map<string, PhaseRecap>()

const NO_LANES = { kind: "none" } as const satisfies WorkStripStepsLanes

export function useWorkStrip(): WorkStripModel {
  const source = useWorkStripSource()
  const opened = useWorkStripSteps((state) => state.opened)
  const toggle = useWorkStripSteps((state) => state.toggle)
  const expandDone = useWorkStripSteps((state) => state.expandDone)
  const expandSteps = useWorkStripSteps((state) => state.expandSteps)
  const unfoldWorkflowColumn = useWorkStripSteps((state) => state.unfoldWorkflowColumn)
  const openWorkflowRun = useWorkStripSteps((state) => state.openWorkflowRun)
  const selectWorkflowAgent = useWorkStripSteps((state) => state.selectWorkflowAgent)
  const selectWorkflowMain = useWorkStripSteps((state) => state.selectWorkflowMain)
  const closePhase = useWorkStripSteps((state) => state.closePhase)
  const landOnLane = useWorkStripSteps((state) => state.landOnLane)
  const pickLane = useLanePick((state) => state.pickLane)
  const pickMain = useLanePick((state) => state.pickMain)
  const turns = useMainViewTurns()
  const workflowRuns = useSession((session) => session.state.workflowRuns)
  const models = useSession((session) => session.state.modelEffortSupport)
  const cwd = useSession((session) => session.state.cwd)
  const now = useNowWhile(source.kind === "shown" && source.counting)
  // 狭い画面は帯の幅が足りず、経過と「手順」を押し出すので出さない。
  const readingLabel = useReadingSection((state) =>
    state.outlineCollapsed && source.kind === "shown" && !source.phoneWidth
      ? readingLabelOf(readingSectionOf(state))
      : "",
  )

  if (source.kind === "hidden") {
    return { kind: "none" }
  }

  const { turnStepList, result, pending, turn, backgroundTasks, phoneWidth, working, exchange } =
    source
  const { plan } = turnStepList
  const shown = source.shownPlan.plan
  const planned = shown.kind === "planned" ? plannedPhasesOf(shown) : []
  const nowPhase = currentPhaseOf(shown)
  const status = workStripStatusOf({
    result,
    phaseName: nowPhase.kind === "phase" ? nowPhase.name : "",
    planned: planned.length > 0,
    pending,
    laneSettle: laneSettleOf(source.lane, source.shownPlan.settle, workflowRuns),
  })
  const list: WorkStripSteps["list"] =
    opened.kind === "steps" && opened.exchange === exchange
      ? {
          kind: "open",
          landing: opened.landing,
          doneExpanded: opened.doneExpanded,
          stepsExpanded: opened.stepsExpanded,
          unfoldedWorkflowColumns: opened.unfoldedWorkflowColumns,
          openedWorkflowRuns: opened.openedWorkflowRuns,
          selectedWorkflowAgent: opened.selectedWorkflowAgent,
        }
      : { kind: "closed" }
  const elapsedWord =
    result === "failed" ? FINISHED_LABEL : turnElapsedLabel(turn, backgroundTasks.length)
  const elapsedText = turnElapsedText(turn, backgroundTasks.length, now)
  // 狭い画面は数えているあいだ「経過」の語を落とし、フェーズ名の幅を空ける（終わったあとの「所要」は残す）。
  const elapsedLabel =
    phoneWidth && result !== "failed" && source.counting
      ? elapsedText
      : `${elapsedWord} ${elapsedText}`
  const countedUntil = turnCountedUntil(turn, backgroundTasks.length, now)
  const recaps =
    list.kind === "closed"
      ? NO_RECAPS
      : phaseRecapsOf(turnStepList.trail, { kind: "stamped", at: countedUntil })
  const estimate =
    shown.kind === "planned"
      ? remainingEstimateOf({
          rows: phaseDurations(
            source.shownPlan.trail,
            { kind: "stamped", at: countedUntil },
            "none",
          ),
          current: shown.current,
          rangePending: shown.delegatedRange.kind === "pending",
          shown:
            (result === "working" || result === "background") &&
            !phoneWidth &&
            source.shownPlan.settle === "open",
        })
      : NO_ESTIMATE
  const { lane } = source
  const mainRow = mainRowShownOf(lane.kind === "none" ? [] : lane.views, plan)
  const originTitleOf = (turnId: number): string =>
    turns.find((candidate) => candidate.id === turnId)?.request?.text ?? ""
  const mainRowMaterial = mainRow
    ? { mainRow: { main: plan, title: source.newestTurn?.request?.text ?? "" } }
    : {}
  const pickModel = lanePickModelOf(lane, workflowRuns, countedUntil, {
    ...mainRowMaterial,
    originTitleOf,
  })
  const onPick = (taskId: LaneTaskId): void => {
    if (taskId === MAIN_ROW_ID) {
      pickMain(exchange)
      closePhase()
      landOnLane(exchange)
      return
    }
    const run =
      lane.kind === "lane" || lane.kind === "main"
        ? lane.views.find((v) => v.lane.taskId === taskId)?.lane.run
        : undefined
    if (pickModel.kind === "none" || run === undefined) {
      return
    }
    const option = pickModel.options.find((candidate) => candidate.taskId === taskId)
    pickLane(exchange, taskId, run, option?.settled ?? false)
    closePhase()
    landOnLane(exchange)
  }
  const steps = workStripStepsOf({
    ...(cwd === undefined ? {} : { cwd }),
    list,
    steps: turnStepList.steps,
    segments: source.mainSegments,
    recaps,
    finished: !working,
    phaseTimes:
      source.newestTurn === undefined || working
        ? NO_PHASE_TIMES
        : finalPhaseTimesOf(source.newestTurn),
    backgroundTasks,
    workflowRuns,
    phaseIds: plan.kind === "planned" ? plan.phaseIds : [],
    delegatedRange: plan.kind === "planned" ? plan.delegatedRange : NO_DELEGATED_RANGE,
    lanes: stepsLanesOf(lane, countedUntil, {
      ...mainRowMaterial,
      mainShown: lane.kind === "main",
      originTitleOf,
    }),
    models,
    now,
    elapsedLabel: elapsedLabel,
    onToggle: () => {
      toggle(exchange)
    },
    onExpandDone: () => {
      expandDone(exchange)
    },
    onExpandSteps: () => {
      expandSteps(exchange)
    },
    onUnfoldColumn: (scope, column) => {
      unfoldWorkflowColumn(exchange, scope, column)
    },
    onOpenRun: (taskId) => {
      openWorkflowRun(exchange, taskId)
    },
    onPickLane: onPick,
    onAgentPress: (taskId, index) => {
      selectWorkflowAgent(exchange, taskId, index)
    },
    onMainPress: (taskId, first) => {
      selectWorkflowMain(exchange, taskId, first)
    },
  })
  const lanePick: WorkStripLanePick =
    pickModel.kind === "none" ? pickModel : { ...pickModel, onPick }

  if (!working) {
    return {
      kind: "finished",
      result,
      readingLabel,
      mark: status.mark,
      headLabel: status.heading,
      shortHeadLabel: status.shortHeading,
      statement: status.statement,
      statementTone: status.statementTone,
      estimate: NO_ESTIMATE,
      steps,
      lanePick,
    }
  }

  return {
    kind: "working",
    result,
    readingLabel,
    mark: status.mark,
    headLabel: status.heading,
    shortHeadLabel: status.shortHeading,
    statement: status.statement,
    statementTone: status.statementTone,
    estimate,
    steps,
    lanePick,
  }
}

function laneSettleOf(
  lane: ShownLane,
  settle: ShownPlan["settle"],
  runs: readonly WorkflowRun[],
): LaneSettle {
  if (lane.kind !== "lane") {
    return { kind: "open" }
  }
  switch (settle) {
    case "stopped":
      return { kind: "stopped", reason: laneStopReasonOf(lane.view, runs) }
    case "merged":
      return { kind: "merged" }
    case "open":
      return { kind: "open" }
  }
}

function stepsLanesOf(
  lane: ShownLane,
  countedUntil: number,
  sectioning: WorkStripSectioning,
): WorkStripStepsLanes {
  switch (lane.kind) {
    case "none":
      return NO_LANES
    case "all-settled":
    case "main":
      return { kind: "lanes", views: lane.views, countedUntil, sectioning }
    case "lane":
      return {
        kind: "lanes",
        views: lane.views,
        shownRun: lane.view.lane.run,
        countedUntil,
        sectioning,
      }
  }
}
