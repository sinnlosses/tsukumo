// 「手順」の詳細のレーンの枝。レーンを開始の順に縦に重ね、レーンごとにそのレーンのワークプランで図を描き、最下部に手元を1つ置く。
// メインの着手とマージの箱は描かない（依頼の手順はメインのワークプランのフェーズに結ばれ、レーンのフェーズを指さない）。

import type { TaskId } from "../../../../../../../shared/session-driver/task-id.ts"
import type { LaneStatus, LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import { formatMeasured } from "../../../../../../../shared/utils/elapsed-time.ts"
import {
  LANE_STATUS_LOOK,
  laneCountedUntilOf,
  type LaneView,
} from "../../../../../../domain/lane-view.ts"
import { workflowRunElapsedOf } from "../../../../../../domain/workflow-run-elapsed.ts"
import { phaseRecapsOf } from "../../../domain/phase-recap.ts"
import { workSegmentsOf } from "../../../domain/work-segment.ts"
import {
  type DiagramScope,
  isPhasesUnfolded,
  type SelectedWorkflowAgent,
  unfoldedColumnsOf,
  type UnfoldedWorkflowColumn,
} from "../../../stores/work-strip-step-list.ts"
import { phaseRowSlotOf, stepsPhaseRowsOf } from "./steps-phase-row.ts"
import { type WorkflowAgentHand, workflowHandOf } from "./workflow-agent-hand.ts"
import { type WorkflowAgentCount, workflowAgentCountsOf } from "./workflow-diagram-view.ts"
import { type WorkflowDiagram, workflowDiagramOf } from "./workflow-diagram.ts"

type LaneScope = Extract<DiagramScope, { readonly kind: "lane" }>

/**
 * レーン1本の見出しと図。`open` はそのレーンのワークプランの `phaseIds`・今のフェーズ・列の所要で描いた図、`folded` は見出し1行に畳んだ形。
 * `finished` はレーンが済んだ（マージした）か。済んだら最後の列に色を付け、全部の列を開く。
 */
export type WorkStripLane = {
  readonly scope: LaneScope
  readonly taskId: LaneTaskId
  readonly title: string
  readonly status: LaneStatus
  readonly counts: readonly WorkflowAgentCount[]
  readonly elapsed: string
  readonly view:
    | {
        readonly kind: "open"
        readonly diagram: WorkflowDiagram
        readonly columnDurations: ReadonlyMap<string, string>
        readonly finished: boolean
        readonly planCurrentKey?: string
      }
    | { readonly kind: "folded" }
}

/** 詳細の最下部に置く手元。`run` は持ち主のエージェントのいるレーンの実行。名札はタスク ID を頭に付ける。 */
export type WorkStripLaneHand = { readonly run: TaskId; readonly hand: WorkflowAgentHand }

export type WorkStripLaneDiagrams = {
  readonly lanes: readonly WorkStripLane[]
  readonly hand?: WorkStripLaneHand
}

/**
 * レーンの図の並び。開くのは、決着していないレーン・プログレスバーに出ているレーン（`shownRun`）・利用者が開いたレーンで、ほかは見出し1行に畳む。
 * 手元は、選んだ箱がレーンの実行にあればその手元、無ければプログレスバーに出ているレーンの既定の手元（出ているレーンが無ければ置かない）。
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
    const elapsed = workflowRunElapsedOf(run, input.now)
    const scope: LaneScope = { kind: "lane", run: view.lane.run }
    const open =
      !LANE_STATUS_LOOK[view.status].settled ||
      view.lane.run === input.shownRun ||
      input.openedWorkflowRuns.includes(view.lane.run)
    return {
      scope,
      taskId: view.lane.taskId,
      title: view.title,
      status: view.status,
      counts: workflowAgentCountsOf(run),
      elapsed: elapsed.kind === "known" ? formatMeasured(elapsed) : "",
      view: open ? openViewOf(view, run, scope, input) : { kind: "folded" },
    }
  })
  const selected = input.selectedWorkflowAgent
  const selectedView =
    selected.kind === "agent"
      ? input.views.find((view) => view.lane.run === selected.taskId)
      : undefined
  const handView = selectedView ?? input.views.find((view) => view.lane.run === input.shownRun)
  if (handView === undefined) {
    return { lanes }
  }
  const { hand } = workflowHandOf(
    runOf(handView),
    selectedView === undefined ? { kind: "none" } : selected,
    input.now,
    [],
  )
  return hand === undefined
    ? { lanes }
    : {
        lanes,
        hand: {
          run: handView.lane.run,
          hand: { ...hand, name: `${handView.lane.taskId} の ${hand.name}` },
        },
      }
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
  }
}
