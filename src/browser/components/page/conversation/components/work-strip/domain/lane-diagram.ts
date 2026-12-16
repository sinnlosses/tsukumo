// 「手順」の詳細のレーンの枝。レーンを開始の順に縦に並べ、ピルに表示中の1本だけをそのレーンのワークプランで図に描き、手元をその図の直下に置く。ほかはレーンの1行に畳む。
// メインの着手とマージの箱は描かない（依頼の手順はメインのワークプランのフェーズに結ばれ、レーンのフェーズを指さない）。

import type { TaskId } from "../../../../../../../shared/session-driver/task-id.ts"
import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import { laneCountedUntilOf, type LaneView } from "../../../../../../domain/lane-view.ts"
import { phaseRecapsOf } from "../../../domain/phase-recap.ts"
import { workSegmentsOf } from "../../../domain/work-segment.ts"
import {
  type DiagramScope,
  isPhasesUnfolded,
  type SelectedWorkflowAgent,
  unfoldedColumnsOf,
  type UnfoldedWorkflowColumn,
} from "../../../stores/work-strip-step-list.ts"
import { type LaneRowModel, laneRowOf } from "./lane-row.ts"
import { phaseRowSlotOf, stepsPhaseRowsOf } from "./steps-phase-row.ts"
import { type WorkflowAgentHand, workflowHandOf } from "./workflow-agent-hand.ts"
import { type WorkflowDiagram, workflowDiagramOf } from "./workflow-diagram.ts"

type LaneScope = Extract<DiagramScope, { readonly kind: "lane" }>

/**
 * レーン1本の見出しと図。`open` はそのレーンのワークプランの `phaseIds`・今のフェーズ・列の所要で描いた図、`folded` は見出し1行に畳んだ形。
 * `finished` はレーンが済んだ（マージした）か。済んだら最後の列に色を付け、全部の列を開く。
 */
export type WorkStripLane = {
  readonly scope: LaneScope
  readonly taskId: LaneTaskId
  readonly row: LaneRowModel
  readonly view:
    | {
        readonly kind: "open"
        readonly diagram: WorkflowDiagram
        readonly columnDurations: ReadonlyMap<string, string>
        readonly finished: boolean
        readonly planCurrentKey?: string
        /** ピルに表示中のレーンか。 */
        readonly shown: boolean
        readonly hand?: WorkflowAgentHand
      }
    | {
        readonly kind: "folded"
        /** `pick` はピルの表示を替えて開く。`open` は全部のレーンが決着したあとに、そのレーンだけを開く。 */
        readonly press: "pick" | "open"
      }
}

export type WorkStripLaneDiagrams = {
  readonly lanes: readonly WorkStripLane[]
}

/**
 * レーンの図の並び。開くのは、プログレスバーに出ているレーン（`shownRun`）だけで、ほかは見出し1行に畳む。
 * 全部のレーンが決着して `shownRun` が無いときは、利用者が開いたレーンだけを開く（決着していないレーンがあるあいだは `openedWorkflowRuns` を読まない）。
 * 手元は開いたレーンごとに持つ。選んだ箱がそのレーンの実行にあればその手元、無ければそのレーンの既定の手元。
 * `countedUntil` は列の所要を閉じる時刻。
 */
export function laneDiagramsOf(input: {
  readonly views: readonly LaneView[]
  readonly shownRun?: TaskId
  readonly workflowRuns: readonly WorkflowRun[]
  readonly unfoldedPhaseScopes: readonly DiagramScope[]
  readonly unfoldedWorkflowColumns: readonly UnfoldedWorkflowColumn[]
  readonly openedWorkflowRuns: readonly TaskId[]
  readonly selectedWorkflowAgent: SelectedWorkflowAgent
  readonly now: number
  readonly countedUntil: number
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
        : { kind: "folded", press: input.shownRun === undefined ? "open" : "pick" },
    }
  })
  return { lanes }
}

function emptyRunOf(taskId: TaskId): WorkflowRun {
  return { taskId, ended: false, phases: [], agents: [] }
}

function openViewOf(
  view: LaneView,
  run: WorkflowRun,
  scope: LaneScope,
  input: {
    readonly unfoldedPhaseScopes: readonly DiagramScope[]
    readonly unfoldedWorkflowColumns: readonly UnfoldedWorkflowColumn[]
    readonly shownRun?: TaskId
    readonly selectedWorkflowAgent: SelectedWorkflowAgent
    readonly now: number
    readonly countedUntil: number
  },
): Extract<WorkStripLane["view"], { readonly kind: "open" }> {
  const { plan } = view
  const finished = view.status === "merged"
  const recaps = phaseRecapsOf(view.trail, {
    kind: "stamped",
    at: laneCountedUntilOf(view, run, input.countedUntil),
  })
  const { rows } = stepsPhaseRowsOf(
    workSegmentsOf(plan, { asking: false, finished }).segments.map((segment) =>
      phaseRowSlotOf(segment, recaps),
    ),
    [],
  )
  const keyOf = (phaseIndex: number): readonly string[] => {
    const key = plan.phaseIds[phaseIndex]
    return key === undefined ? [] : [key]
  }
  const planCurrentKey = rows
    .filter((row) => row.state === "current" || row.state === "asking")
    .flatMap((row) => keyOf(row.phaseIndex))[0]
  const unfolded = isPhasesUnfolded(input.unfoldedPhaseScopes, scope)
  const { hand } = workflowHandOf(run, input.selectedWorkflowAgent, input.now, [])
  return {
    kind: "open",
    diagram: workflowDiagramOf(
      run,
      plan.phaseIds,
      input.now,
      {
        phases: finished || unfolded,
        refoldable: !finished && unfolded,
        columns: unfoldedColumnsOf(input.unfoldedWorkflowColumns, scope),
      },
      planCurrentKey,
    ),
    columnDurations: new Map(
      rows.flatMap((row) => keyOf(row.phaseIndex).map((key) => [key, row.duration] as const)),
    ),
    finished,
    ...(planCurrentKey === undefined ? {} : { planCurrentKey }),
    shown: view.lane.run === input.shownRun,
    ...(hand === undefined
      ? {}
      : { hand: { ...hand, name: `${view.lane.taskId} の ${hand.name}` } }),
  }
}
