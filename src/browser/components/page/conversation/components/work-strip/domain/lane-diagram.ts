// 「手順」の面のレーンの並び。区分ごとに「メイン」とレーンの行を並べ、開いた1つだけを工程表にする。ほかは1行に畳む。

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
import type { SheetOwner } from "../../../stores/work-strip-step-list.ts"
import { type LaneRowModel, laneRowOf, mainRowOf } from "./lane-row.ts"
import { type LaneSectionHead, laneSectionsOf } from "./lane-section.ts"
import { type ProcessSheet, processSheetOf, type SheetOpening } from "./process-sheet.ts"

/** 行を開いた工程表か、畳んだ1行か。 */
type LaneSheetView =
  | { readonly kind: "open"; readonly sheet: ProcessSheet }
  | { readonly kind: "folded" }

export type WorkStripLane = {
  readonly taskId: LaneTaskId
  readonly run: TaskId
  readonly row: LaneRowModel
  readonly view: LaneSheetView
}

/** 区分の材料。`mainRow` は「メイン」の行を出すときの今の依頼のメインのワークプランと題、`originTitleOf` は起点の依頼の文を引く。 */
export type WorkStripSectioning = {
  readonly mainRow?: { readonly main: LatestWorkPlan; readonly title: string }
  readonly originTitleOf: (turnId: number) => string
}

export type WorkStripSectionEntry =
  | { readonly kind: "main"; readonly row: LaneRowModel; readonly view: LaneSheetView }
  | { readonly kind: "lane"; readonly lane: WorkStripLane }

export type WorkStripLaneSection = {
  readonly head: LaneSectionHead
  readonly entries: readonly WorkStripSectionEntry[]
}

/**
 * `press` は畳んだ行を押したときの動き。`pick` はピルの表示を替えて開く。
 * `open` は全部のレーンが決着したあとで、ピルの表示を替えずにその1つだけを開く。
 */
export type WorkStripLaneDiagrams = {
  readonly sections: readonly WorkStripLaneSection[]
  readonly press: "pick" | "open"
}

/**
 * `shown` はピルに出ている1つ（全部のレーンが決着したあとは無い）、`open` は開く1つ。
 * `mainSheet` は `open` が `main` のときに「メイン」の行の場所に置く工程表、`opening` は開いたレーンの開閉。
 * `finished` は依頼が閉じたか、`countedUntil` は行の所要を閉じる時刻、`models` はモデルの表示名を引く表。
 */
type LaneDiagramSource = {
  readonly views: readonly LaneView[]
  readonly shown?: SheetOwner
  readonly open?: SheetOwner
  readonly opening: SheetOpening
  readonly mainSheet: ProcessSheet
  readonly workflowRuns: readonly WorkflowRun[]
  readonly finished: boolean
  readonly models: readonly ModelEffortSupport[]
  readonly now: number
  readonly countedUntil: number
  readonly sectioning: WorkStripSectioning
}

const FOLDED = { kind: "folded" } as const satisfies LaneSheetView

export function laneDiagramsOf(input: LaneDiagramSource): WorkStripLaneDiagrams {
  const { open, sectioning } = input
  const { mainRow } = sectioning
  const laneOf = (view: LaneView): WorkStripLane => {
    const { taskId, run } = view.lane
    return {
      taskId,
      run,
      row: laneRowOf(view),
      view:
        open?.kind === "lane" && open.run === run
          ? { kind: "open", sheet: laneSheetOf(view, input) }
          : FOLDED,
    }
  }
  return {
    sections: laneSectionsOf(input.views, {
      mainRow: mainRow !== undefined,
      originTitleOf: sectioning.originTitleOf,
    }).map((section): WorkStripLaneSection => ({
      head: section.head,
      entries: section.entries.flatMap((entry): readonly WorkStripSectionEntry[] => {
        if (entry.kind === "lane") {
          return [{ kind: "lane", lane: laneOf(entry.view) }]
        }
        return mainRow === undefined
          ? []
          : [
              {
                kind: "main",
                row: mainRowOf(mainRow.main, mainRow.title),
                view: open?.kind === "main" ? { kind: "open", sheet: input.mainSheet } : FOLDED,
              },
            ]
      }),
    })),
    press: input.shown === undefined ? "open" : "pick",
  }
}

/** 行はピルと同じく、依頼が閉じたかレーンがマージ済みなら全部済みにする。止めたレーンは、依頼が閉じても止めた行を残す。 */
function laneSheetOf(view: LaneView, input: LaneDiagramSource): ProcessSheet {
  const run =
    input.workflowRuns.find((candidate) => candidate.taskId === view.lane.run) ??
    emptyRunOf(view.lane.run)
  const stopped = view.status === "stopped"
  const finished = !stopped && (input.finished || view.status === "merged")
  const recaps = phaseRecapsOf(view.trail, {
    kind: "stamped",
    at: laneCountedUntilOf(view, run, input.countedUntil),
  })
  return processSheetOf({
    segments: workSegmentsOf(view.plan, { asking: false, finished }).segments,
    result: stopped ? "stopped" : finished ? "done" : "working",
    recaps: new Map(
      [...recaps].map(([key, recap]) => [
        key,
        { ...recap, duration: laneMeasuredOf(view, recap.duration) },
      ]),
    ),
    groups: [],
    runs: [run],
    phaseIds: view.plan.phaseIds,
    models: input.models,
    now: input.now,
    opening: input.opening,
  })
}

function emptyRunOf(taskId: TaskId): WorkflowRun {
  return { taskId, ended: false, phases: [], agents: [] }
}
