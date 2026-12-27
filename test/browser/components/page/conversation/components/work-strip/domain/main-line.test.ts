import { describe, expect, it } from "vitest"

import { mainLineOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/main-line.ts"
import type { MainHand } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/process-sheet-hand.ts"
import type { ProcessSheet } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/process-sheet.ts"
import type { LaneView } from "../../../../../../../../src/browser/components/page/conversation/domain/lane-view.ts"
import type { LaneStatus } from "../../../../../../../../src/shared/session/lane.ts"
import { EMPTY_WORK_PLAN_TRAIL } from "../../../../../../../../src/shared/session/work-plan-trail.ts"
import type { LatestWorkPlan } from "../../../../../../../../src/shared/session/work-plan.ts"
import { workSegmentsOf } from "../../../../../../../../src/shared/session/work-segment.ts"
import { LANE_PLAN, laneOf } from "../../../../../../../fixture/lane.ts"

const PLAN: LatestWorkPlan = {
  kind: "planned",
  phases: ["架空の着手", ["架空の作り直し", "架空の調整", "架空の下調べ"], "架空のマージ"],
  phaseIds: ["prep", "T-a", "T-b", "survey", "merge"],
  current: 1,
  finishedInGroup: [],
  phaseSummary: "",
  delegatedRange: { kind: "none" },
  skippedPhases: [],
  awaitingSummary: { kind: "none" },
}

const { segments } = workSegmentsOf(PLAN, { asking: false, finished: false })

const viewOf = (taskId: string, status: LaneStatus): LaneView => ({
  lane: laneOf(taskId, `wf-${taskId}`),
  plan: { kind: "planned", ...LANE_PLAN, current: 1 },
  trail: EMPTY_WORK_PLAN_TRAIL,
  title: "架空の題",
  status,
})

const handOf = (key: string, failed: boolean): MainHand => ({
  kind: "main",
  key,
  total: 1,
  rest: { kind: "none" },
  groups: [
    {
      key,
      heading: { kind: "none" },
      steps: [
        {
          key: `step-${key}`,
          label: "Bash: 架空",
          nested: false,
          status: { kind: "done", finishedAt: { kind: "restored" } },
          failure: failed
            ? { kind: "failed", outputText: "架空の出力", inputText: "{}" }
            : { kind: "none" },
        },
      ],
    },
  ],
})

/** 着手には済んだ手順、レーンに分かれた行には失敗した手順があり、マージはまだの工程表。 */
const SHEET: ProcessSheet = {
  planned: true,
  outside: [],
  stages: segments.map((segment, position) => ({
    key: segment.key,
    name: segment.phases.map((phase) => phase.name).join("・"),
    state: position === 0 ? "done" : position === 1 ? "current" : "upcoming",
    duration: "",
    by: "",
    ...(position === 2
      ? {}
      : {
          body: {
            disclosure: position === 1 ? "pinned" : "closed",
            summary: "",
            crew: [],
            hand: handOf(segment.key, position === 1),
          },
        }),
  })),
}

const lineOf = (
  input: Partial<Pick<Parameters<typeof mainLineOf>[0], "views" | "openKey" | "landsOnFailure">>,
) =>
  mainLineOf({
    sheet: SHEET,
    segments,
    phaseIds: PLAN.phaseIds,
    views: [],
    landsOnFailure: false,
    ...input,
  })

const openKeysOf = (line: ReturnType<typeof lineOf>): readonly string[] =>
  line.stages.flatMap((stage) => (stage.open ? [stage.key] : []))

describe("mainLineOf", () => {
  it("項は工程表の行と同じ並びで、レーンのフェーズは本数と決着の数に替え、並ぶレーンでないフェーズの名前を続ける", () => {
    const { stages } = lineOf({ views: [viewOf("T-a", "merged"), viewOf("T-b", "running")] })

    expect(stages.map((stage) => [stage.name, stage.settled, stage.state])).toEqual([
      ["架空の着手", "", "done"],
      ["レーン 2本・架空の下調べ", "決着 1", "current"],
      ["架空のマージ", "", "upcoming"],
    ])
  })

  it("前の依頼のレーンは、同じタスク ID のフェーズがあっても数えない", () => {
    const carried: LaneView = {
      ...viewOf("T-a", "running"),
      origin: { turnId: 1, at: { kind: "stamped", at: 1000 } },
    }

    expect(lineOf({ views: [carried] }).stages[1]).toMatchObject({
      name: "架空の作り直し・架空の調整・架空の下調べ",
      settled: "",
    })
  })

  it("手順のある項だけが手元を持ち、今の項も押すまで開かない", () => {
    const line = lineOf({})

    expect(line.stages.map((stage) => stage.hand !== undefined)).toEqual([true, true, false])
    expect(openKeysOf(line)).toEqual([])
    expect(openKeysOf(lineOf({ openKey: segments[0]?.key ?? "" }))).toEqual([segments[0]?.key])
  })

  it("手順の無い項の鍵を渡しても開かない", () => {
    expect(openKeysOf(lineOf({ openKey: segments[2]?.key ?? "" }))).toEqual([])
  })

  it("失敗した手順を指して開いたときは、その手順のある項を開き、別の項を開けばそちらだけになる", () => {
    expect(openKeysOf(lineOf({ landsOnFailure: true }))).toEqual([segments[1]?.key])
    expect(openKeysOf(lineOf({ landsOnFailure: true, openKey: segments[0]?.key ?? "" }))).toEqual([
      segments[0]?.key,
    ])
  })
})
