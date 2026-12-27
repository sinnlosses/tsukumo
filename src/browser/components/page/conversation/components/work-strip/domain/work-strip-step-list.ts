// 進み具合のプログレスバーの「手順」で開く全体の詳細の中身を組む。開いているときだけ、工程表とレーンの並びを組む。

import type { BackgroundTask } from "../../../../../../../shared/session-driver/background-task.ts"
import type { TaskId } from "../../../../../../../shared/session-driver/task-id.ts"
import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import type { ModelEffortSupport } from "../../../../../../../shared/session/session-event-setting.ts"
import type { WorkStripSegment } from "../../../../../../../shared/session/work-segment.ts"
import type { WorkStripResult } from "../../../../../../../shared/session/work-strip-status.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import type { PhaseTimesView } from "../../../../../../domain/report/report-phase-time.ts"
import type { TurnStep } from "../../../../../../domain/turn-step.ts"
import {
  currentWorkStepGroups,
  toBackgroundListView,
  type CurrentWorkBackgroundList,
} from "../../../../../../features/current-work/current-work-step.ts"
import type { LaneView } from "../../../domain/lane-view.ts"
import type { PhaseRecap } from "../../../domain/phase-recap.ts"
import { workflowBoxStateOf } from "../../../domain/workflow-box-state.ts"
import {
  MAIN_SHEET,
  type SheetOwner,
  type SheetTouch,
  sheetTouchOf,
  type StepsLanding,
} from "../../../stores/work-strip-step-list.ts"
import {
  laneDiagramsOf,
  type WorkStripLaneDiagrams,
  type WorkStripSectioning,
} from "./lane-diagram.ts"
import { type MainLine, mainLineOf } from "./main-line.ts"
import { type ProcessSheet, processSheetOf, type SheetOpening } from "./process-sheet.ts"

/** 全体の詳細が開いているか。`landing` は開いた面をどこへ連れていくか。`openedOwner` は全部のレーンが決着したあとに押して開いた1つ。 */
export type WorkStripStepsList =
  | { readonly kind: "closed" }
  | {
      readonly kind: "open"
      readonly landing: StepsLanding
      readonly touch?: SheetTouch
      readonly openedOwner?: SheetOwner
    }

/**
 * 詳細の中身。`sheet` はレーンの無い依頼の工程表、`lanes` はレーンのある依頼のレーンの並び。
 * `mainLine` はその下のメインの工程で、メインの工程表を「メイン」の行の場所に開いているあいだは無い。
 */
export type WorkStripDiagrams =
  | { readonly kind: "sheet"; readonly sheet: ProcessSheet }
  | ({ readonly kind: "lanes"; readonly mainLine?: MainLine } & WorkStripLaneDiagrams)

/**
 * 詳細が描くレーン。`none` はレーンの無い依頼。`shown` はプログレスバーに出ているレーンか「メイン」（全部のレーンが決着したあとは無い）、
 * `countedUntil` は行の所要を閉じる時刻。
 */
export type WorkStripStepsLanes =
  | { readonly kind: "none" }
  | {
      readonly kind: "lanes"
      readonly views: readonly LaneView[]
      readonly shown?: SheetOwner
      readonly countedUntil: number
      readonly sectioning: WorkStripSectioning
    }

/** 開いている工程表1つで、行・担当・手元を押したときの動き。 */
export type SheetPress = {
  readonly onExpandDone: () => void
  readonly onUnfoldStage: (key: string) => void
  readonly onAgentPress: (run: TaskId, index: number) => void
  readonly onOpenStage: (key: string) => void
  /** 今の行のほかに開いた行を閉じる。 */
  readonly onCloseStage: () => void
  readonly onExpandHand: (key: string) => void
}

/** 「手順」の口と、押すと重なって開く依頼の全体の詳細。 */
export type WorkStripSteps = SheetPress & {
  readonly list: WorkStripStepsList
  readonly onToggle: () => void
  /** 開いていないときは中身が無い（行の無い工程表か、空のレーンの並び）。 */
  readonly diagrams: WorkStripDiagrams
  /** 「メインの工程」の項を開く。閉じるのは `onCloseStage`。 */
  readonly onOpenMainStage: (key: string) => void
  /** 全部のレーンが決着したあとに、畳んだ行を押して開く。 */
  readonly onOpenSheet: (owner: SheetOwner) => void
  readonly onPickLane: (taskId: LaneTaskId) => void
  /** レーンの数「2 レーン」。工程表の依頼は空。 */
  readonly phaseCountLabel: string
  /** 済んだ姿のときだけ出す、最終レポートのフェーズごとの所要時間。作業中は `none`。 */
  readonly phaseTimes: PhaseTimesView
  /** 「バックグラウンドタスク」の区画。 */
  readonly backgroundList: CurrentWorkBackgroundList
  /** 失敗したエージェントがいるか（閉じていても言う）。 */
  readonly hasFailedAgent: boolean
  /** 1行目の右端に出す依頼全体の経過（作業中は「経過 …」、閉じたあとは「所要 …」）。 */
  readonly elapsedLabel: string
  /** 答え待ちのフェーズに置く「お伺いへ」。狭い画面の板だけが出す。 */
  readonly inquiry: StepsInquiry
}

export type StepsInquiry =
  | { readonly kind: "none" }
  | { readonly kind: "offered"; readonly press: () => void }

/** 押したときの動き。どれも、いま開いている工程表の持ち主と組で返す。 */
export type StepsActions = {
  readonly onToggle: () => void
  readonly onPickLane: (taskId: LaneTaskId) => void
  readonly onOpenSheet: (owner: SheetOwner) => void
  readonly sheetPressOf: (owner: SheetOwner) => SheetPress & Pick<WorkStripSteps, "onOpenMainStage">
}

/**
 * 詳細の材料。`segments`・`recaps`・`steps`・`phaseIds` はメインのワークプランと依頼の手順のもの。`segments` は `ProcessSheetSource` の `segments`。
 * `cwd` は会話の作業ディレクトリで、メインの手順の対象のパスの基準。`models` はモデルの表示名を引く表。
 */
type StepsInput = {
  readonly result: WorkStripResult
  readonly segments: readonly WorkStripSegment[]
  readonly cwd?: string
  readonly list: WorkStripStepsList
  readonly steps: readonly TurnStep[]
  readonly recaps: ReadonlyMap<string, PhaseRecap>
  readonly finished: boolean
  readonly phaseTimes: PhaseTimesView
  readonly backgroundTasks: readonly BackgroundTask[]
  readonly workflowRuns: readonly WorkflowRun[]
  readonly phaseIds: readonly string[]
  readonly lanes: WorkStripStepsLanes
  readonly models: readonly ModelEffortSupport[]
  readonly now: number
  readonly elapsedLabel: string
  readonly actions: StepsActions
}

type OpenList = Extract<WorkStripStepsList, { readonly kind: "open" }>

const CLOSED_SHEET = {
  planned: false,
  stages: [],
  outside: [],
} as const satisfies ProcessSheet

/** 工程表に出ない、エージェント0件の実行は、バックグラウンドタスクの区画に残す。 */
export function workStripStepsOf(input: StepsInput): WorkStripSteps {
  const { list, lanes } = input
  if (lanes.kind === "lanes") {
    return laneStepsOf(input, lanes)
  }
  const sheetRuns = new Set(
    input.workflowRuns.filter((run) => run.agents.length > 0).map((run) => run.taskId),
  )
  return {
    ...sharedStepsOf(input, MAIN_SHEET),
    diagrams: {
      kind: "sheet",
      sheet:
        list.kind === "open"
          ? mainSheetOf(input, input.workflowRuns, openingOf(list, MAIN_SHEET, "open"))
          : CLOSED_SHEET,
    },
    phaseCountLabel: "",
    backgroundList: toBackgroundListView(
      input.backgroundTasks.filter((task) => !sheetRuns.has(task.taskId)),
    ),
  }
}

function mainSheetOf(
  input: StepsInput,
  runs: readonly WorkflowRun[],
  opening: SheetOpening,
): ProcessSheet {
  return processSheetOf({
    segments: input.segments,
    result: input.result,
    recaps: input.recaps,
    groups: currentWorkStepGroups(input.steps, input.cwd),
    runs,
    phaseIds: input.phaseIds,
    models: input.models,
    now: input.now,
    opening,
  })
}

/** 持ち主が `owner` の工程表が開いているときの、`sheet` の側の開閉。もう片方の側で行を開いているあいだは、こちらの行を閉じる。 */
function openingOf(list: OpenList, owner: SheetOwner, sheet: "open" | "main"): SheetOpening {
  const touch = sheetTouchOf(list.touch, owner)
  const { stage } = touch
  return {
    doneExpanded: touch.doneExpanded,
    stage:
      stage.kind !== "stage"
        ? stage
        : stage.sheet === sheet
          ? { kind: "stage", key: stage.key }
          : { kind: "none" },
    ...(touch.agent === undefined ? {} : { agent: touch.agent }),
    unfolded: touch.unfoldedStages,
    ...(touch.expandedHand === undefined ? {} : { expandedHand: touch.expandedHand }),
    landsOnFailure: list.landing.kind === "failure",
  }
}

/** レーンの有無に関わらず、口・押したときの動き・所要時間の帯・経過は同じ。 */
function sharedStepsOf(
  input: StepsInput,
  owner: SheetOwner,
): Omit<WorkStripSteps, "diagrams" | "phaseCountLabel" | "backgroundList"> {
  const { actions } = input
  return {
    list: input.list,
    hasFailedAgent: input.workflowRuns.some((run) =>
      run.agents.some((agent) => workflowBoxStateOf(agent, run.ended) === "failed"),
    ),
    onToggle: actions.onToggle,
    onPickLane: actions.onPickLane,
    onOpenSheet: actions.onOpenSheet,
    ...actions.sheetPressOf(owner),
    phaseTimes: input.phaseTimes,
    elapsedLabel: input.elapsedLabel,
    inquiry: { kind: "none" },
  }
}

/** レーンのある依頼の詳細。レーンでない実行は工程表に出さず、バックグラウンドタスクの区画に残す。 */
function laneStepsOf(
  input: StepsInput,
  lanes: Extract<WorkStripStepsLanes, { readonly kind: "lanes" }>,
): WorkStripSteps {
  const { list } = input
  const laneRuns = new Set<TaskId>(lanes.views.map((view) => view.lane.run))
  return {
    ...sharedStepsOf(input, openOwnerOf(lanes, list) ?? MAIN_SHEET),
    diagrams:
      list.kind === "open"
        ? laneSheetsOf(input, lanes, list)
        : { kind: "lanes", sections: [], press: "pick" },
    phaseCountLabel: `${String(lanes.views.length)} レーン`,
    backgroundList: toBackgroundListView(
      input.backgroundTasks.filter((task) => !laneRuns.has(task.taskId)),
    ),
  }
}

/** 開く工程表の持ち主。ピルに出ているもの、無ければ押して開いたもの。どちらも無ければ、どれも開かない。 */
function openOwnerOf(
  lanes: Extract<WorkStripStepsLanes, { readonly kind: "lanes" }>,
  list: WorkStripStepsList,
): SheetOwner | undefined {
  return lanes.shown ?? (list.kind === "open" ? list.openedOwner : undefined)
}

function laneSheetsOf(
  input: StepsInput,
  lanes: Extract<WorkStripStepsLanes, { readonly kind: "lanes" }>,
  list: OpenList,
): WorkStripDiagrams {
  const open = openOwnerOf(lanes, list)
  const owner = open ?? MAIN_SHEET
  const mainOpen = open?.kind === "main" && lanes.sectioning.mainRow !== undefined
  const lineOpening = openingOf(list, owner, "main")
  const mainSheet = mainSheetOf(input, [], mainOpen ? openingOf(list, owner, "open") : lineOpening)
  return {
    kind: "lanes",
    ...laneDiagramsOf({
      views: lanes.views,
      ...(lanes.shown === undefined ? {} : { shown: lanes.shown }),
      ...(open === undefined ? {} : { open }),
      opening: { ...openingOf(list, owner, "open"), landsOnFailure: false },
      mainSheet,
      workflowRuns: input.workflowRuns,
      finished: input.finished,
      models: input.models,
      now: input.now,
      countedUntil: lanes.countedUntil,
      sectioning: lanes.sectioning,
    }),
    ...(mainOpen
      ? {}
      : {
          mainLine: mainLineOf({
            sheet: mainSheet,
            segments: input.segments,
            phaseIds: input.phaseIds,
            views: lanes.views,
            ...(lineOpening.stage.kind === "stage" ? { openKey: lineOpening.stage.key } : {}),
            landsOnFailure: lineOpening.landsOnFailure && lineOpening.stage.kind === "untouched",
          }),
        }),
  }
}
