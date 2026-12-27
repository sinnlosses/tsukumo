import { describe, expect, it } from "vitest"

import {
  laneDiagramsOf,
  type WorkStripSectionEntry,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-diagram.ts"
import type {
  ProcessSheet,
  SheetOpening,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/process-sheet.ts"
import type { LaneView } from "../../../../../../../../src/browser/components/page/conversation/domain/lane-view.ts"
import {
  MAIN_SHEET,
  type SheetOwner,
} from "../../../../../../../../src/browser/components/page/conversation/stores/work-strip-step-list.ts"
import type { LaneStatus } from "../../../../../../../../src/shared/session/lane.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../../../src/shared/session/work-plan-trail.ts"
import type { LatestWorkPlan } from "../../../../../../../../src/shared/session/work-plan.ts"
import type { WorkflowRun } from "../../../../../../../../src/shared/session/workflow-run.ts"
import { LANE_PLAN, laneOf } from "../../../../../../../fixture/lane.ts"
import { checkedTaskId } from "../../../../../../../fixture/task-id.ts"

function viewOf(taskId: string, run: string, status: LaneStatus): LaneView {
  return {
    lane: laneOf(taskId, run),
    plan: { kind: "planned", ...LANE_PLAN, current: 1 },
    trail: EMPTY_WORK_PLAN_TRAIL,
    title: "架空の題",
    status,
  }
}

function runOf(run: string): WorkflowRun {
  return {
    taskId: checkedTaskId(run),
    ended: false,
    phases: [],
    agents: [
      { index: 0, phaseTitle: "impl-1", steps: [], stepCount: 0, state: "progress", startedAt: 1 },
    ],
  }
}

const OPENING: SheetOpening = {
  doneExpanded: false,
  stage: { kind: "untouched" },
  unfolded: [],
  landsOnFailure: false,
}
const MAIN_PROCESS: ProcessSheet = { planned: true, stages: [], outside: [] }
const MAIN_PLAN: LatestWorkPlan = { kind: "planned", ...LANE_PLAN, current: 1 }

const laneSheet = (run: string): SheetOwner => ({ kind: "lane", run: checkedTaskId(run) })

function diagramsOf(input: {
  readonly views: readonly LaneView[]
  readonly shown?: SheetOwner
  readonly open?: SheetOwner
  readonly finished?: boolean
  readonly withMain?: boolean
}) {
  const open = input.open ?? input.shown
  return laneDiagramsOf({
    views: input.views,
    ...(input.shown === undefined ? {} : { shown: input.shown }),
    ...(open === undefined ? {} : { open }),
    opening: OPENING,
    mainSheet: MAIN_PROCESS,
    workflowRuns: [runOf("wf-a"), runOf("wf-b")],
    finished: input.finished ?? false,
    models: [],
    now: 100,
    countedUntil: 100,
    sectioning: {
      ...(input.withMain === true ? { mainRow: { main: MAIN_PLAN, title: "架空の依頼" } } : {}),
      originTitleOf: () => "",
    },
  })
}

const entriesOf = (
  diagrams: ReturnType<typeof diagramsOf>,
): readonly (readonly [string, string])[] =>
  diagrams.sections.flatMap((section) =>
    section.entries.map((entry): readonly [string, string] => [
      taskIdOf(entry),
      viewIn(entry).kind,
    ]),
  )

const taskIdOf = (entry: WorkStripSectionEntry): string =>
  entry.kind === "main" ? entry.row.taskId : entry.lane.taskId
const viewIn = (entry: WorkStripSectionEntry) =>
  entry.kind === "main" ? entry.view : entry.lane.view

const sheetsOf = (diagrams: ReturnType<typeof diagramsOf>): readonly ProcessSheet[] =>
  diagrams.sections.flatMap((section) =>
    section.entries.flatMap((entry) => {
      const view = viewIn(entry)
      return view.kind === "open" ? [view.sheet] : []
    }),
  )

describe("laneDiagramsOf の開く行", () => {
  const running = [viewOf("T-a", "wf-a", "running"), viewOf("T-b", "wf-b", "running")]

  it("表示中のレーンだけを工程表で開き、どちらを選んでも並びは変わらない", () => {
    expect(entriesOf(diagramsOf({ views: running, shown: laneSheet("wf-a") }))).toEqual([
      ["T-a", "open"],
      ["T-b", "folded"],
    ])
    expect(entriesOf(diagramsOf({ views: running, shown: laneSheet("wf-b") }))).toEqual([
      ["T-a", "folded"],
      ["T-b", "open"],
    ])
  })

  it("全部が決着していて押していなければどれも開かず、押せば押した1つだけを開く", () => {
    const views = [viewOf("T-a", "wf-a", "merged"), viewOf("T-b", "wf-b", "stopped")]

    expect(entriesOf(diagramsOf({ views })).map(([, kind]) => kind)).toEqual(["folded", "folded"])
    expect(
      entriesOf(diagramsOf({ views, open: laneSheet("wf-b") })).map(([, kind]) => kind),
    ).toEqual(["folded", "open"])
  })

  it("「メイン」を開くと、「メイン」の行の場所にメインの工程表が入り、レーンは全部畳む", () => {
    const carried = running.map((view): LaneView => ({
      ...view,
      origin: { turnId: 1, at: { kind: "stamped", at: 1000 } },
    }))
    const diagrams = diagramsOf({ views: carried, shown: MAIN_SHEET, withMain: true })

    expect(entriesOf(diagrams)).toEqual([
      ["メイン", "open"],
      ["T-a", "folded"],
      ["T-b", "folded"],
    ])
    expect(sheetsOf(diagrams)).toEqual([MAIN_PROCESS])
  })

  it("畳んだ行を押したときの動きは、ピルに表示中のものがあれば pick、無ければ open", () => {
    expect(diagramsOf({ views: running, shown: laneSheet("wf-a") }).press).toBe("pick")
    expect(diagramsOf({ views: running, open: laneSheet("wf-a") }).press).toBe("open")
  })
})

describe("laneDiagramsOf のレーンの工程表", () => {
  const stagesOf = (status: LaneStatus, finished: boolean) =>
    sheetsOf(
      diagramsOf({ views: [viewOf("T-a", "wf-a", status)], shown: laneSheet("wf-a"), finished }),
    ).flatMap((sheet) => sheet.stages.map((stage) => [stage.name, stage.state]))

  it("行はレーンのワークプランのフェーズで、今の行にそのレーンの実行の担当が入る", () => {
    const [sheet] = sheetsOf(
      diagramsOf({ views: [viewOf("T-a", "wf-a", "running")], shown: laneSheet("wf-a") }),
    )

    expect(stagesOf("running", false)).toEqual([
      ["架空の計画", "done"],
      ["架空の実装", "current"],
      ["架空の受け入れ", "upcoming"],
      ["架空の送り出し", "upcoming"],
    ])
    expect(sheet?.stages[1]?.body?.crew.map((band) => band.run)).toEqual(["wf-a"])
  })

  it("依頼が閉じたら全部済みにするが、止めたレーンは止めた行を残す", () => {
    expect(stagesOf("running", true).map(([, state]) => state)).toEqual([
      "done",
      "done",
      "done",
      "done",
    ])
    expect(stagesOf("stopped", true).map(([, state]) => state)).toEqual([
      "done",
      "stopped",
      "upcoming",
      "upcoming",
    ])
  })
})
