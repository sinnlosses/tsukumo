// 進み具合のプログレスバーの「手順」で開く全体の詳細の中身を組む。開いているときだけ、行と手順の群を組む。

import { omit } from "remeda"

import type { PhaseTimesView } from "../../../../../../../shared/report/report-phase-time.ts"
import type { BackgroundTask } from "../../../../../../../shared/session-driver/background-task.ts"
import type { TaskId } from "../../../../../../../shared/session-driver/task-id.ts"
import type { TurnStep } from "../../../../../../../shared/session/turn-step.ts"
import type { DelegatedRange } from "../../../../../../../shared/session/work-plan.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import { formatMeasured } from "../../../../../../../shared/utils/elapsed-time.ts"
import type { LaneView } from "../../../../../../domain/lane-view.ts"
import { workflowRunElapsedOf } from "../../../../../../domain/workflow-run-elapsed.ts"
import {
  currentWorkStepGroups,
  toBackgroundListView,
  type CurrentWorkBackgroundList,
  type CurrentWorkStepGroup,
} from "../../../../../../features/current-work/current-work-step.ts"
import type { PhaseRecap } from "../../../domain/phase-recap.ts"
import type { WorkStripSegment } from "../../../domain/work-segment.ts"
import { workflowBoxStateOf } from "../../../domain/workflow-box-state.ts"
import {
  type DiagramScope,
  isPhasesUnfolded,
  MAIN_DIAGRAM_SCOPE,
  type SelectedWorkflowAgent,
  type StepsLanding,
  unfoldedColumnsOf,
  type UnfoldedWorkflowColumn,
} from "../../../stores/work-strip-step-list.ts"
import { laneDiagramsOf, type WorkStripLaneDiagrams } from "./lane-diagram.ts"
import type { RemainingEstimate } from "./remaining-estimate.ts"
import { phaseRowSlotOf, type StepsPhaseRow, stepsPhaseRowsOf } from "./steps-phase-row.ts"
import { type StepsPlanItem, stepsPlanCardOf } from "./steps-plan-card.ts"
import { type WorkflowAgentHand, workflowHandOf } from "./workflow-agent-hand.ts"
import {
  columnKeysOf,
  type WorkflowAgentCount,
  workflowAgentCountsOf,
} from "./workflow-diagram-view.ts"
import { type WorkflowDiagram, workflowDiagramOf } from "./workflow-diagram.ts"
import {
  type WorkflowMainStepEnds,
  type WorkflowMainStepSpan,
  workflowMainStepEndsOf,
} from "./workflow-main-step.ts"

/** 図の両端に置くメインの箱の材料。`duration` は表示の字で、測れなければ空。 */
export type WorkStripMainBox = {
  readonly count: number
  readonly duration: string
}

/** 着手（範囲の前）とマージ（範囲の後ろ）のメインの箱。手順が1件も無い側は持たない。 */
export type WorkStripMainBoxes = {
  readonly prelude?: WorkStripMainBox
  readonly landing?: WorkStripMainBox
  /** マージの箱を置く列の鍵（範囲の次のフェーズ）。 */
  readonly landingKey?: string
}

/** 全体の詳細が開いているか。`landing` は開いた面をどこへ連れていくか。 */
export type WorkStripStepsList =
  | { readonly kind: "closed" }
  | {
      readonly kind: "open"
      readonly landing: StepsLanding
      readonly doneExpanded: boolean
      readonly stepsExpanded: boolean
      readonly unfoldedPhaseScopes: readonly DiagramScope[]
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
 * `countedUntil` は列の所要を閉じる時刻。
 */
export type WorkStripStepsLanes =
  | { readonly kind: "none" }
  | {
      readonly kind: "lanes"
      readonly views: readonly LaneView[]
      readonly shownRun?: TaskId
      readonly countedUntil: number
    }

/**
 * ワークフロースクリプト1本の図。`open` は図の形と、列の鍵ごとの見出しの所要（フェーズの行から外した所要）と、
 * 手元に出すエージェント（エージェントがいなければ無い）。
 * `folded` は畳んだ見出し1行のエージェントの数と所要。
 */
export type WorkStripWorkflow = {
  readonly taskId: TaskId
  readonly name: string
  readonly counts: readonly WorkflowAgentCount[]
  readonly view:
    | {
        readonly kind: "open"
        readonly diagram: WorkflowDiagram
        readonly mainBoxes: WorkStripMainBoxes
        readonly columnDurations: ReadonlyMap<string, string>
        /** 依頼が済んだか。済んだら最後の列に色を付ける。 */
        readonly finished: boolean
        /** ワークプランの今のフェーズの id。 */
        readonly planCurrentKey?: string
        readonly hand?: WorkflowAgentHand
      }
    | { readonly kind: "folded"; readonly agentCount: number; readonly duration: string }
}

/** 「手順」の口と、押すと重なって開く依頼の全体の詳細。 */
export type WorkStripSteps = {
  readonly list: WorkStripStepsList
  readonly onToggle: () => void
  readonly onExpandDone: () => void
  readonly onExpandSteps: () => void
  /** 開いていないときは図が無い（`runs` の空の並び）。 */
  readonly diagrams: WorkStripDiagrams
  readonly onUnfoldPhases: (scope: DiagramScope) => void
  readonly onFoldPhases: (scope: DiagramScope) => void
  readonly onUnfoldColumn: (scope: DiagramScope, column: string) => void
  readonly onOpenRun: (taskId: TaskId) => void
  readonly onAgentPress: (taskId: TaskId, index: number) => void
  readonly onPreludePress: (taskId: TaskId) => void
  /** 「4 フェーズ」（レーンのある依頼は「2 レーン」）。ワークプランが無ければ空。 */
  readonly phaseCountLabel: string
  /** 並べる項目（済んだ n フェーズの畳み・フェーズの行・ほか n フェーズ）。 */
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
  /** 下端に添える目安の残り。出さないときは `none`。 */
  readonly estimate: RemainingEstimate
}

const WORKFLOW_FALLBACK_NAME = "ワークフロースクリプト"

/**
 * 詳細の材料。`segments`・`recaps`・`steps`・`phaseIds`・`delegatedRange` はメインのワークプランと依頼の手順のもの。
 * `cwd` は会話の作業ディレクトリで、メインの手順の対象のパスの基準。
 */
type StepsInput = {
  readonly cwd?: string
  readonly estimate: RemainingEstimate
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
  readonly now: number
  readonly elapsedLabel: string
  readonly onToggle: () => void
  readonly onExpandDone: () => void
  readonly onExpandSteps: () => void
  readonly onUnfoldPhases: (scope: DiagramScope) => void
  readonly onFoldPhases: (scope: DiagramScope) => void
  readonly onUnfoldColumn: (scope: DiagramScope, column: string) => void
  readonly onOpenRun: (taskId: TaskId) => void
  readonly onAgentPress: (taskId: TaskId, index: number) => void
  readonly onPreludePress: (taskId: TaskId) => void
}

export function workStripStepsOf(input: StepsInput): WorkStripSteps {
  const { list, lanes } = input
  if (lanes.kind === "lanes") {
    return laneStepsOf(input, lanes)
  }
  const runs = list.kind === "open" ? listedRunsOf(input, list) : []
  const preludeIds = new Set(
    runs.flatMap(({ open, ends }) =>
      open ? (ends?.prelude.steps ?? []).map((step) => step.toolUseId) : [],
    ),
  )
  const planRows =
    list.kind === "open"
      ? stepsPhaseRowsOf(
          input.segments.map((segment) => phaseRowSlotOf(segment, input.recaps)),
          currentWorkStepGroups(
            input.steps.filter((step) => !preludeIds.has(step.toolUseId)),
            input.cwd,
          ),
        )
      : { rows: [], rest: [] }
  const planCurrentKeys = planRows.rows.flatMap((row) => {
    const key = input.phaseIds[row.phaseIndex]
    return (row.state === "current" || row.state === "asking") && key !== undefined ? [key] : []
  })
  const planCurrentKey = planCurrentKeys[0]
  const drawn = list.kind === "open" ? drawnWorkflowsOf(input, list, runs, planCurrentKey) : []
  const diagramKeys = new Set(drawn.flatMap((workflow) => workflow.phaseKeys))
  const columnKeyOf = (row: StepsPhaseRow): readonly string[] => {
    const key = input.phaseIds[row.phaseIndex]
    return key !== undefined && diagramKeys.has(key) ? [key] : []
  }
  const isColumnRow = (row: StepsPhaseRow): boolean => columnKeyOf(row).length > 0
  const columnDurations = new Map(
    planRows.rows.flatMap((row) => columnKeyOf(row).map((key) => [key, row.duration] as const)),
  )
  const drawnTaskIds = new Set(drawn.map((workflow) => workflow.taskId))
  return {
    ...sharedStepsOf(input),
    diagrams: {
      kind: "runs",
      workflows: drawn.map((workflow): WorkStripWorkflow => ({
        ...omit(workflow, ["phaseKeys"]),
        view:
          workflow.view.kind === "open"
            ? {
                ...workflow.view,
                columnDurations,
                finished: input.finished,
                ...(planCurrentKey === undefined ? {} : { planCurrentKey }),
              }
            : workflow.view,
      })),
    },
    phaseCountLabel: planRows.rows.length === 0 ? "" : `${String(planRows.rows.length)} フェーズ`,
    card: cardOf(
      input,
      planRows.rows.filter((row) => !isColumnRow(row)),
    ),
    rest: planRows.rest,
    backgroundList: toBackgroundListView(
      input.backgroundTasks.filter((task) => !drawnTaskIds.has(task.taskId)),
    ),
  }
}

/** 図とメインの行の組み方に関わらず、口・畳みの操作・所要時間の帯・経過・目安の残りは同じ。 */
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
    onUnfoldPhases: input.onUnfoldPhases,
    onFoldPhases: input.onFoldPhases,
    onUnfoldColumn: input.onUnfoldColumn,
    onOpenRun: input.onOpenRun,
    onAgentPress: input.onAgentPress,
    onPreludePress: input.onPreludePress,
    phaseTimes: input.phaseTimes,
    elapsedLabel: input.elapsedLabel,
    estimate: input.estimate,
  }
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
  const planRows =
    list.kind === "open"
      ? stepsPhaseRowsOf(
          input.segments.map((segment) => phaseRowSlotOf(segment, input.recaps)),
          currentWorkStepGroups(input.steps, input.cwd),
        )
      : { rows: [], rest: [] }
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
          { kind: "lanes" },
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
              unfoldedPhaseScopes: list.unfoldedPhaseScopes,
              unfoldedWorkflowColumns: list.unfoldedWorkflowColumns,
              openedWorkflowRuns: list.openedWorkflowRuns,
              selectedWorkflowAgent: list.selectedWorkflowAgent,
              now: input.now,
              countedUntil: lanes.countedUntil,
            }),
          }
        : { kind: "lanes", lanes: [] },
    phaseCountLabel: `${String(lanes.views.length)} レーン`,
    card,
    rest: planRows.rest,
    backgroundList: toBackgroundListView(
      input.backgroundTasks.filter((task) => !laneRuns.has(task.taskId)),
    ),
  }
}

/** 図にするワークフロースクリプト。`phaseKeys` は図の列になったフェーズの id（畳んだ列と「これから」の列を含む）。 */
type DrawnWorkflow = Omit<WorkStripWorkflow, "view"> & {
  readonly phaseKeys: readonly string[]
  readonly view:
    | {
        readonly kind: "open"
        readonly diagram: WorkflowDiagram
        readonly mainBoxes: WorkStripMainBoxes
        readonly hand?: WorkflowAgentHand
      }
    | { readonly kind: "folded"; readonly agentCount: number; readonly duration: string }
}

/**
 * 図に並べるワークフロースクリプト1本。`ends` はその両端のメインの手順、
 * `open` は図を開いて描くか（いちばん新しいものと、利用者が開いたもの）。
 * 開いて描くものの着手の手順は着手の箱の手元に出すので、フェーズの行とどの行にも付かない群からは外す。
 */
type ListedRun = {
  readonly run: WorkflowRun
  readonly ends?: WorkflowMainStepEnds
  readonly open: boolean
}

/** 新しい順のワークフロースクリプトと、その両端と開いて描くか。 */
function listedRunsOf(
  input: {
    readonly steps: readonly TurnStep[]
    readonly workflowRuns: readonly WorkflowRun[]
    readonly delegatedRange: DelegatedRange
  },
  list: Extract<WorkStripStepsList, { readonly kind: "open" }>,
): readonly ListedRun[] {
  const range = input.delegatedRange
  const ends = workflowMainStepEndsOf(
    input.steps,
    input.workflowRuns.length,
    range.kind === "range" ? range.first + range.count : undefined,
  )
  return input.workflowRuns
    .map((run, index): ListedRun => {
      const runEnds = ends[index]
      return {
        run,
        ...(runEnds === undefined ? {} : { ends: runEnds }),
        open:
          index === input.workflowRuns.length - 1 || list.openedWorkflowRuns.includes(run.taskId),
      }
    })
    .toReversed()
}

function mainBoxOf(span: WorkflowMainStepSpan): readonly WorkStripMainBox[] {
  return span.count === 0
    ? []
    : [
        {
          count: span.count,
          duration: span.duration.kind === "known" ? formatMeasured(span.duration) : "",
        },
      ]
}

function drawnWorkflowsOf(
  input: {
    readonly backgroundTasks: readonly BackgroundTask[]
    readonly phaseIds: readonly string[]
    readonly delegatedRange: DelegatedRange
    readonly finished: boolean
    readonly now: number
    readonly cwd?: string
  },
  list: Extract<WorkStripStepsList, { readonly kind: "open" }>,
  runs: readonly ListedRun[],
  planCurrentKey?: string,
): readonly DrawnWorkflow[] {
  const range = input.delegatedRange
  const landingKey = range.kind === "range" ? input.phaseIds[range.first + range.count] : undefined
  return runs.map(({ run, ends: runMain, open }): DrawnWorkflow => {
    const [prelude] = runMain === undefined ? [] : mainBoxOf(runMain.prelude)
    const [landing] = runMain === undefined ? [] : mainBoxOf(runMain.landing)
    const base = {
      taskId: run.taskId,
      name:
        input.backgroundTasks.find((task) => task.taskId === run.taskId)?.description ??
        WORKFLOW_FALLBACK_NAME,
      counts: workflowAgentCountsOf(run),
    }
    if (!open) {
      const elapsed = workflowRunElapsedOf(run, input.now)
      return {
        ...base,
        phaseKeys: [],
        view: {
          kind: "folded",
          agentCount: run.agents.length,
          duration: elapsed.kind === "known" ? formatMeasured(elapsed) : "",
        },
      }
    }
    const unfolded = isPhasesUnfolded(list.unfoldedPhaseScopes, MAIN_DIAGRAM_SCOPE)
    const diagram = workflowDiagramOf(
      run,
      input.phaseIds,
      input.now,
      {
        phases: input.finished || unfolded,
        refoldable: !input.finished && unfolded,
        columns: unfoldedColumnsOf(list.unfoldedWorkflowColumns, MAIN_DIAGRAM_SCOPE),
      },
      planCurrentKey,
      prelude !== undefined,
    )
    const mapped = run.agents
      .map((agent) => agent.phaseTitle)
      .filter((title) => input.phaseIds.includes(title))
    return {
      ...base,
      phaseKeys: [...diagram.columns.flatMap(columnKeysOf), ...mapped],
      view: {
        kind: "open",
        diagram,
        mainBoxes: {
          ...(prelude === undefined ? {} : { prelude }),
          ...(landing === undefined || landingKey === undefined ? {} : { landing, landingKey }),
        },
        ...workflowHandOf(
          run,
          list.selectedWorkflowAgent,
          input.now,
          prelude === undefined ? [] : (runMain?.prelude.steps ?? []),
          input.cwd,
        ),
      },
    }
  })
}
