// 進み具合のプログレスバーの「手順」で開く全体の詳細の中身を組む。開いているときだけ、行と手順の群を組む。

import type { BackgroundTask } from "../../../../../../../shared/session-driver/background-task.ts"
import type { TaskId } from "../../../../../../../shared/session-driver/task-id.ts"
import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import type { ModelEffortSupport } from "../../../../../../../shared/session/session-event-setting.ts"
import type { DelegatedRange } from "../../../../../../../shared/session/work-plan.ts"
import type { WorkStripSegment } from "../../../../../../../shared/session/work-segment.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import { LANE_STATUS_LOOK, type LaneView } from "../../../../../../domain/lane-view.ts"
import type { PhaseTimesView } from "../../../../../../domain/report/report-phase-time.ts"
import type { TurnStep } from "../../../../../../domain/turn-step.ts"
import { workflowBoxStateOf } from "../../../../../../domain/workflow-box-state.ts"
import {
  currentWorkStepGroups,
  toBackgroundListView,
  type CurrentWorkBackgroundList,
  type CurrentWorkStepGroup,
} from "../../../../../../features/current-work/current-work-step.ts"
import type { PhaseRecap } from "../../../domain/phase-recap.ts"
import type {
  DiagramScope,
  SelectedWorkflowAgent,
  StepsLanding,
  UnfoldedWorkflowColumn,
} from "../../../stores/work-strip-step-list.ts"
import {
  laneDiagramsOf,
  type WorkStripLaneDiagrams,
  type WorkStripSectioning,
} from "./lane-diagram.ts"
import { phaseRowSlotOf, type StepsPhaseRow, stepsPhaseRowsOf } from "./steps-phase-row.ts"
import { type StepsPlanItem, stepsPlanCardOf } from "./steps-plan-card.ts"
import { drawnWorkflowsOf, type WorkStripWorkflow } from "./workflow-run-diagram.ts"

/** 全体の詳細が開いているか。`landing` は開いた面をどこへ連れていくか。 */
export type WorkStripStepsList =
  | { readonly kind: "closed" }
  | {
      readonly kind: "open"
      readonly landing: StepsLanding
      readonly doneExpanded: boolean
      readonly stepsExpanded: boolean
      readonly unfoldedWorkflowColumns: readonly UnfoldedWorkflowColumn[]
      readonly openedWorkflowRuns: readonly TaskId[]
      readonly selectedWorkflowAgent: SelectedWorkflowAgent
    }

/**
 * 詳細の頭の図。`runs` はレーンの無い依頼のワークフロースクリプトの図（新しい順。どれもメインのワークプランで描く）、
 * `lanes` はレーンのある依頼のレーンの図（開始の順）と最下部の手元。
 */
export type WorkStripDiagrams =
  | { readonly kind: "runs"; readonly workflows: readonly WorkStripWorkflow[] }
  | ({ readonly kind: "lanes" } & WorkStripLaneDiagrams)

/**
 * 詳細が描くレーン。`none` はレーンの無い依頼。`shownRun` はプログレスバーに出ているレーンの実行（全部のレーンが決着してメインを出しているあいだは無い）、
 * `countedUntil` は段の所要を閉じる時刻。
 */
export type WorkStripStepsLanes =
  | { readonly kind: "none" }
  | {
      readonly kind: "lanes"
      readonly views: readonly LaneView[]
      readonly shownRun?: TaskId
      readonly countedUntil: number
      readonly sectioning: WorkStripSectioning
    }

/** 「手順」の口と、押すと重なって開く依頼の全体の詳細。 */
export type WorkStripSteps = {
  readonly list: WorkStripStepsList
  readonly onToggle: () => void
  readonly onExpandDone: () => void
  readonly onExpandSteps: () => void
  /** 開いていないときは図が無い（`runs` の空の並び）。 */
  readonly diagrams: WorkStripDiagrams
  readonly onUnfoldColumn: (scope: DiagramScope, column: string) => void
  readonly onOpenRun: (taskId: TaskId) => void
  readonly onPickLane: (taskId: LaneTaskId) => void
  readonly onAgentPress: (taskId: TaskId, index: number) => void
  /** 段の位置が `first` の「メイン」を押したとき。 */
  readonly onMainPress: (taskId: TaskId, first: number) => void
  /** 「4 フェーズ」（レーンのある依頼は「2 レーン」）。ワークプランが無ければ空。 */
  readonly phaseCountLabel: string
  /** 並べる項目（済んだ n フェーズの畳み・フェーズの行・ほか n フェーズ）。ワークフロースクリプトの図を描く依頼は空。 */
  readonly card: readonly StepsPlanItem[]
  /** どの行にも付かない手順の群。 */
  readonly rest: readonly CurrentWorkStepGroup[]
  /** 済んだ姿のときだけ末尾に出す、最終レポートのフェーズごとの所要時間。作業中は `none`。 */
  readonly phaseTimes: PhaseTimesView
  /** 実行中の手順と依頼の手順の間に出す「バックグラウンドタスク」の区画。 */
  readonly backgroundList: CurrentWorkBackgroundList
  /** 失敗したエージェントがいるか（閉じていても言う）。 */
  readonly hasFailedAgent: boolean
  /** 1行目の右端に出す依頼全体の経過（作業中は「経過 …」、閉じたあとは「所要 …」）。 */
  readonly elapsedLabel: string
}

/**
 * 詳細の材料。`segments`・`recaps`・`steps`・`phaseIds`・`delegatedRange` はメインのワークプランと依頼の手順のもの。
 * `cwd` は会話の作業ディレクトリで、メインの手順の対象のパスの基準。`models` はモデルの表示名を引く表。
 */
type StepsInput = {
  readonly cwd?: string
  readonly list: WorkStripStepsList
  readonly steps: readonly TurnStep[]
  readonly segments: readonly WorkStripSegment[]
  readonly recaps: ReadonlyMap<string, PhaseRecap>
  readonly finished: boolean
  readonly phaseTimes: PhaseTimesView
  readonly backgroundTasks: readonly BackgroundTask[]
  readonly workflowRuns: readonly WorkflowRun[]
  readonly phaseIds: readonly string[]
  readonly delegatedRange: DelegatedRange
  readonly lanes: WorkStripStepsLanes
  readonly models: readonly ModelEffortSupport[]
  readonly now: number
  readonly elapsedLabel: string
  readonly onToggle: () => void
  readonly onExpandDone: () => void
  readonly onExpandSteps: () => void
  readonly onUnfoldColumn: (scope: DiagramScope, column: string) => void
  readonly onOpenRun: (taskId: TaskId) => void
  readonly onPickLane: (taskId: LaneTaskId) => void
  readonly onAgentPress: (taskId: TaskId, index: number) => void
  readonly onMainPress: (taskId: TaskId, first: number) => void
}

/** ワークフロースクリプトの図を描く依頼は、全部のフェーズが図の段になるので、フェーズの行を並べない。 */
export function workStripStepsOf(input: StepsInput): WorkStripSteps {
  const { list, lanes } = input
  if (lanes.kind === "lanes") {
    return laneStepsOf(input, lanes)
  }
  const drawn = list.kind === "open" ? drawnWorkflowsOf(input, list) : []
  const planRows = planRowsOf(input)
  const drawnTaskIds = new Set(drawn.map((workflow) => workflow.taskId))
  return {
    ...sharedStepsOf(input),
    diagrams: { kind: "runs", workflows: drawn },
    phaseCountLabel: planRows.rows.length === 0 ? "" : `${String(planRows.rows.length)} フェーズ`,
    card: drawn.length === 0 ? cardOf(input, planRows.rows) : [],
    rest: planRows.rest,
    backgroundList: toBackgroundListView(
      input.backgroundTasks.filter((task) => !drawnTaskIds.has(task.taskId)),
    ),
  }
}

/** 図とメインの行の組み方に関わらず、口・畳みの操作・所要時間の帯・経過は同じ。 */
function sharedStepsOf(
  input: StepsInput,
): Omit<WorkStripSteps, "diagrams" | "phaseCountLabel" | "card" | "rest" | "backgroundList"> {
  return {
    list: input.list,
    hasFailedAgent: input.workflowRuns.some((run) =>
      run.agents.some((agent) => workflowBoxStateOf(agent, run.ended) === "failed"),
    ),
    onToggle: input.onToggle,
    onExpandDone: input.onExpandDone,
    onExpandSteps: input.onExpandSteps,
    onUnfoldColumn: input.onUnfoldColumn,
    onOpenRun: input.onOpenRun,
    onPickLane: input.onPickLane,
    onAgentPress: input.onAgentPress,
    onMainPress: input.onMainPress,
    phaseTimes: input.phaseTimes,
    elapsedLabel: input.elapsedLabel,
  }
}

/** メインのワークプランのフェーズの行と、どの行にも付かない手順の群。閉じているあいだは組まない。 */
function planRowsOf(input: StepsInput): ReturnType<typeof stepsPhaseRowsOf> {
  return input.list.kind === "open"
    ? stepsPhaseRowsOf(
        input.segments.map((segment) => phaseRowSlotOf(segment, input.recaps)),
        currentWorkStepGroups(input.steps, input.cwd),
      )
    : { rows: [], rest: [] }
}

function cardOf(input: StepsInput, rows: readonly StepsPhaseRow[]): readonly StepsPlanItem[] {
  const { list } = input
  return list.kind === "open"
    ? stepsPlanCardOf({
        rows,
        finished: input.finished,
        landing: list.landing,
        doneExpanded: list.doneExpanded,
        stepsExpanded: list.stepsExpanded,
      })
    : []
}

function laneGroupLabelOf(views: readonly LaneView[]): string {
  const settled = views.filter((view) => LANE_STATUS_LOOK[view.status].settled).length
  return `レーン ${String(views.length)} 本 · 決着 ${String(settled)}`
}

/**
 * レーンのある依頼の詳細。図はレーンの枝（{@link laneDiagramsOf}）で描き、メインの行からは id がレーンのタスク ID の行（図で描いた）を外して、その位置に `lanes` の項目を置く。
 * レーンでない実行は図にせず、バックグラウンドタスクの区画に残す。
 */
function laneStepsOf(
  input: StepsInput,
  lanes: Extract<WorkStripStepsLanes, { readonly kind: "lanes" }>,
): WorkStripSteps {
  const { list } = input
  const laneTaskIds = new Set<string>(lanes.views.map((view) => view.lane.taskId))
  const laneRuns = new Set<TaskId>(lanes.views.map((view) => view.lane.run))
  const planRows = planRowsOf(input)
  const isLaneRow = (row: StepsPhaseRow): boolean => {
    const key = input.phaseIds[row.phaseIndex]
    return key !== undefined && laneTaskIds.has(key)
  }
  const firstLaneRow = planRows.rows.findIndex(isLaneRow)
  const card: readonly StepsPlanItem[] =
    firstLaneRow < 0
      ? cardOf(input, planRows.rows)
      : [
          ...cardOf(input, planRows.rows.slice(0, firstLaneRow)),
          { kind: "lanes", label: laneGroupLabelOf(lanes.views) },
          ...cardOf(
            input,
            planRows.rows.slice(firstLaneRow).filter((row) => !isLaneRow(row)),
          ),
        ]
  return {
    ...sharedStepsOf(input),
    diagrams:
      list.kind === "open"
        ? {
            kind: "lanes",
            ...laneDiagramsOf({
              views: lanes.views,
              shownRun: lanes.shownRun,
              workflowRuns: input.workflowRuns,
              unfoldedWorkflowColumns: list.unfoldedWorkflowColumns,
              openedWorkflowRuns: list.openedWorkflowRuns,
              selectedWorkflowAgent: list.selectedWorkflowAgent,
              finished: input.finished,
              models: input.models,
              now: input.now,
              countedUntil: lanes.countedUntil,
              sectioning: lanes.sectioning,
            }),
          }
        : { kind: "lanes", lanes: [], sections: [] },
    phaseCountLabel: `${String(lanes.views.length)} レーン`,
    card,
    rest: planRows.rest,
    backgroundList: toBackgroundListView(
      input.backgroundTasks.filter((task) => !laneRuns.has(task.taskId)),
    ),
  }
}
