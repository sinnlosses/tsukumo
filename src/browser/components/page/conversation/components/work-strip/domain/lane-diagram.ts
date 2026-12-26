// 「手順」の詳細のレーンの枝。レーンを開始の順に縦に並べ、ピルに表示中の1本だけをそのレーンのワークプランの1段の図に描き、手元をその図の直下に置く。ほかはレーンの1行に畳む。
// 「メイン」の群は置かない（依頼の手順はメインのワークプランのフェーズに結ばれ、レーンのフェーズを指さない）。

import type { TaskId } from "../../../../../../../shared/session-driver/task-id.ts"
import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import type { ModelEffortSupport } from "../../../../../../../shared/session/session-event-setting.ts"
import type { LatestWorkPlan } from "../../../../../../../shared/session/work-plan.ts"
import { workSegmentsOf } from "../../../../../../../shared/session/work-segment.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import {
  laneCountedUntilOf,
  laneMeasuredOf,
  type LaneView,
} from "../../../../../../domain/lane-view.ts"
import { phaseRecapsOf } from "../../../domain/phase-recap.ts"
import {
  type DiagramScope,
  type SelectedWorkflowAgent,
  unfoldedColumnsOf,
  type UnfoldedWorkflowColumn,
} from "../../../stores/work-strip-step-list.ts"
import { type LaneRowModel, laneRowOf, mainRowOf } from "./lane-row.ts"
import { type LaneSectionHead, laneSectionsOf } from "./lane-section.ts"
import { type OneRowDiagram, oneRowDiagramOf } from "./one-row-diagram.ts"
import { type WorkflowAgentHand, workflowHandOf } from "./workflow-agent-hand.ts"

type LaneScope = Extract<DiagramScope, { readonly kind: "lane" }>

/** レーン1本の見出しと図。`open` はそのレーンのワークプランで描いた1段の図、`folded` は見出し1行に畳んだ形。 */
export type WorkStripLane = {
  readonly scope: LaneScope
  readonly taskId: LaneTaskId
  readonly row: LaneRowModel
  readonly view:
    | {
        readonly kind: "open"
        readonly diagram: OneRowDiagram
        /** ピルに表示中のレーンか。 */
        readonly shown: boolean
        readonly hand?: WorkflowAgentHand
      }
    | {
        readonly kind: "folded"
        /** `pick` はピルの表示を替えて開く（ピルが「メイン」を表示中のときも）。`open` は全部のレーンが決着したあとに、そのレーンだけを開く。 */
        readonly press: "pick" | "open"
      }
}

/**
 * 区分の材料。`mainRow` は「メイン」の行を出すときの今の依頼のメインのワークプランと題、`mainShown` はピルが「メイン」を表示中か、
 * `originTitleOf` は起点の依頼の文を引く。
 */
export type WorkStripSectioning = {
  readonly mainRow?: { readonly main: LatestWorkPlan; readonly title: string }
  readonly mainShown: boolean
  readonly originTitleOf: (turnId: number) => string
}

/** 区分の1行。「メイン」の行は図を持たず、押すとピルの表示を「メイン」へ替える。 */
export type WorkStripSectionEntry =
  | { readonly kind: "main"; readonly row: LaneRowModel; readonly shown: boolean }
  | { readonly kind: "lane"; readonly lane: WorkStripLane }

export type WorkStripLaneSection = {
  readonly head: LaneSectionHead
  readonly entries: readonly WorkStripSectionEntry[]
}

/** `lanes` は全部のレーンの並び（今の依頼、持ち越しの順）、`sections` はそれを区分に分けた並び。 */
export type WorkStripLaneDiagrams = {
  readonly lanes: readonly WorkStripLane[]
  readonly sections: readonly WorkStripLaneSection[]
}

/**
 * レーンの図の並び。開くのは、プログレスバーに出ているレーン（`shownRun`）だけで、ほかは見出し1行に畳む。
 * 全部のレーンが決着して `shownRun` が無いときは、利用者が開いたレーンだけを開く（決着していないレーンがあるあいだは `openedWorkflowRuns` を読まない）。
 * 手元は開いたレーンごとに持つ。選んだ帯がそのレーンの実行にあればその手元、無ければそのレーンの既定の手元。
 * `finished` は依頼が閉じたか、`countedUntil` は段の所要を閉じる時刻、`models` はモデルの表示名を引く表。
 */
export function laneDiagramsOf(input: {
  readonly views: readonly LaneView[]
  readonly shownRun?: TaskId
  readonly workflowRuns: readonly WorkflowRun[]
  readonly unfoldedWorkflowColumns: readonly UnfoldedWorkflowColumn[]
  readonly openedWorkflowRuns: readonly TaskId[]
  readonly selectedWorkflowAgent: SelectedWorkflowAgent
  readonly finished: boolean
  readonly models: readonly ModelEffortSupport[]
  readonly now: number
  readonly countedUntil: number
  readonly sectioning?: WorkStripSectioning
}): WorkStripLaneDiagrams {
  const runOf = (view: LaneView): WorkflowRun =>
    input.workflowRuns.find((run) => run.taskId === view.lane.run) ?? emptyRunOf(view.lane.run)
  const lanes = input.views.map((view): WorkStripLane => {
    const run = runOf(view)
    const scope: LaneScope = { kind: "lane", run: view.lane.run }
    const open =
      input.shownRun === undefined
        ? input.openedWorkflowRuns.includes(view.lane.run)
        : view.lane.run === input.shownRun
    return {
      scope,
      taskId: view.lane.taskId,
      row: laneRowOf(view, input.workflowRuns, input.countedUntil),
      view: open
        ? openViewOf(view, run, scope, input)
        : {
            kind: "folded",
            press:
              input.shownRun === undefined && input.sectioning?.mainShown !== true
                ? "open"
                : "pick",
          },
    }
  })
  const { sectioning } = input
  const sections = laneSectionsOf(
    input.views.map((view, index) => ({ view, index, origin: view.origin })),
    {
      mainRow: sectioning?.mainRow !== undefined,
      originTitleOf: sectioning?.originTitleOf ?? (() => ""),
    },
  ).map((section): WorkStripLaneSection => ({
    head: section.head,
    entries: section.entries.flatMap((entry): readonly WorkStripSectionEntry[] => {
      if (entry.kind === "lane") {
        const lane = lanes[entry.view.index]
        return lane === undefined ? [] : [{ kind: "lane", lane }]
      }
      return sectioning?.mainRow === undefined
        ? []
        : [
            {
              kind: "main",
              row: mainRowOf(sectioning.mainRow.main, sectioning.mainRow.title),
              shown: sectioning.mainShown,
            },
          ]
    }),
  }))
  return { lanes, sections }
}

function emptyRunOf(taskId: TaskId): WorkflowRun {
  return { taskId, ended: false, phases: [], agents: [] }
}

/** 段はピルと同じく、依頼が閉じたかレーンがマージ済みなら全部済みにする。 */
function openViewOf(
  view: LaneView,
  run: WorkflowRun,
  scope: LaneScope,
  input: {
    readonly unfoldedWorkflowColumns: readonly UnfoldedWorkflowColumn[]
    readonly shownRun?: TaskId
    readonly selectedWorkflowAgent: SelectedWorkflowAgent
    readonly finished: boolean
    readonly models: readonly ModelEffortSupport[]
    readonly now: number
    readonly countedUntil: number
  },
): Extract<WorkStripLane["view"], { readonly kind: "open" }> {
  const finished = input.finished || view.status === "merged"
  const diagram = oneRowDiagramOf({
    run,
    segments: workSegmentsOf(view.plan, { asking: false, finished }).segments,
    recaps: new Map(
      [
        ...phaseRecapsOf(view.trail, {
          kind: "stamped",
          at: laneCountedUntilOf(view, run, input.countedUntil),
        }),
      ].map(([key, recap]) => [key, { ...recap, duration: laneMeasuredOf(view, recap.duration) }]),
    ),
    phaseIds: view.plan.phaseIds,
    finished,
    unfolded: unfoldedColumnsOf(input.unfoldedWorkflowColumns, scope),
    models: input.models,
  })
  const { hand } = workflowHandOf(run, input.selectedWorkflowAgent, input.now, {
    diagram,
    models: input.models,
  })
  return {
    kind: "open",
    diagram,
    shown: view.lane.run === input.shownRun,
    ...(hand === undefined
      ? {}
      : { hand: { ...hand, name: `${view.lane.taskId} の ${hand.name}` } }),
  }
}
