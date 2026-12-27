import { describe, expect, it } from "vitest"

import { MAIN_ROW_ID } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/lane-section.ts"
import type {
  ProcessSheet,
  SheetStage,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/process-sheet.ts"
import {
  stepsKeyHintOf,
  stepsKeyMoveOf,
} from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/steps-key-move.ts"
import type { WorkStripDiagrams } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/work-strip-step-list.ts"
import type { LaneTaskId } from "../../../../../../../../src/shared/session/lane.ts"
import { checkedLaneTaskId, laneOf } from "../../../../../../../fixture/lane.ts"

const EMPTY_PROCESS: ProcessSheet = { planned: false, stages: [], outside: [] }
const EMPTY_SHEET: WorkStripDiagrams = { kind: "sheet", sheet: EMPTY_PROCESS }

const LANE_IDS = ["T-a", "T-b", "T-c"].map(checkedLaneTaskId)

/** 先頭に「メイン」、続けて T-a・T-b と、前の依頼の T-c が別の区分に並ぶ面。`open` の行だけが開いている。 */
function lanesOf(open?: LaneTaskId, press: "pick" | "open" = "pick"): WorkStripDiagrams {
  const viewOf = (taskId: LaneTaskId) =>
    taskId === open
      ? ({ kind: "open", sheet: EMPTY_PROCESS } as const)
      : ({ kind: "folded" } as const)
  const rowOf = (taskId: LaneTaskId) => ({
    taskId,
    title: "架空の題",
    mark: "dot" as const,
    status: "running" as const,
    segments: [],
    phaseName: "",
    position: "",
  })
  const laneEntryOf = (taskId: LaneTaskId) => ({
    kind: "lane" as const,
    lane: { ...laneOf(taskId, `wf-${taskId}`), row: rowOf(taskId), view: viewOf(taskId) },
  })
  return {
    kind: "lanes",
    press,
    sections: [
      {
        head: { kind: "own", heading: "この依頼" },
        entries: [
          { kind: "main", row: rowOf(MAIN_ROW_ID), view: viewOf(MAIN_ROW_ID) },
          ...LANE_IDS.slice(0, 2).map(laneEntryOf),
        ],
      },
      {
        head: { kind: "carried", heading: "前の依頼", originTurnId: 1 },
        entries: LANE_IDS.slice(2).map(laneEntryOf),
      },
    ],
  }
}

/** 工程表の行。`disclosure` を渡さなければ、中身の無い開けない行。 */
const stageOf = (key: string, disclosure?: "closed" | "opened" | "pinned"): SheetStage => ({
  key,
  name: key,
  state: disclosure === "pinned" ? "current" : "done",
  duration: "",
  by: "",
  ...(disclosure === undefined ? {} : { body: { disclosure, summary: "", crew: [] } }),
})

const sheetOf = (
  stages: readonly SheetStage[],
  rest: Partial<ProcessSheet> = {},
): WorkStripDiagrams => ({
  kind: "sheet",
  sheet: { planned: true, stages, outside: [], ...rest },
})

const fold = (count: number): Partial<ProcessSheet> => ({ doneFold: { count, total: "" } })
const stage = (key: string, unfoldsDone = false) => ({ kind: "stage", key, unfoldsDone })

describe("stepsKeyMoveOf（工程表）", () => {
  const running = [stageOf("a", "closed"), stageOf("b", "closed"), stageOf("今", "pinned")]
  const upcoming = stageOf("後")
  const done = [stageOf("a", "closed"), stageOf("b"), stageOf("c", "closed")]

  it.each([
    ["今の行で↑は1つ前の行", sheetOf(running), "up", stage("b")],
    [
      "移る先が畳みの中なら、畳みを開いて最後の済みの行",
      sheetOf(running, fold(2)),
      "up",
      stage("b", true),
    ],
    [
      "中身の無い行は飛ばす",
      sheetOf([stageOf("a", "closed"), stageOf("b"), stageOf("今", "pinned")]),
      "up",
      stage("a"),
    ],
    [
      "開いた行から今の行へ戻ると、開いた行を閉じる",
      sheetOf([stageOf("a", "closed"), stageOf("b", "opened"), stageOf("今", "pinned")]),
      "down",
      { kind: "home" },
    ],
    [
      "先頭の↑は端で止まる",
      sheetOf([stageOf("a", "opened"), stageOf("今", "pinned")]),
      "up",
      { kind: "stay" },
    ],
    [
      "これからの行しか無い↓は端で止まる",
      sheetOf([...running, upcoming]),
      "down",
      { kind: "stay" },
    ],
    [
      "ワークプランの外の作業中の行は飛ばす",
      sheetOf(running, { outside: [stageOf("外の今", "pinned"), stageOf("外", "closed")] }),
      "down",
      stage("外"),
    ],
    ["完了した姿の↓は最初の行", sheetOf(done), "down", stage("a")],
    ["完了した姿の↑は最後の行", sheetOf(done), "up", stage("c")],
    [
      "今の行のほかに開ける行が無ければ受けない",
      sheetOf([stageOf("今", "pinned"), upcoming]),
      "up",
      { kind: "ignored" },
    ],
  ] as const)("%s", (_name, diagrams, key, expected) => {
    expect(stepsKeyMoveOf(diagrams, key)).toEqual(expected)
  })
})

describe("stepsKeyMoveOf（レーンの並び）", () => {
  const [A, B, C] = LANE_IDS

  it.each([
    ["先頭のレーンの↑は「メイン」", A, "up", { kind: "lane", taskId: MAIN_ROW_ID }],
    ["「メイン」の↓は次のレーン", MAIN_ROW_ID, "down", { kind: "lane", taskId: A }],
    ["区分をまたいで移る", B, "down", { kind: "lane", taskId: C }],
    ["「メイン」の↑は端で止まる", MAIN_ROW_ID, "up", { kind: "stay" }],
    ["末尾の↓は端で止まる", C, "down", { kind: "stay" }],
  ] as const)("%s", (_name, open, key, expected) => {
    expect(stepsKeyMoveOf(lanesOf(open), key)).toEqual(expected)
  })

  it("全部のレーンが決着したあとは、押して開いた行があっても受けない", () => {
    expect(stepsKeyMoveOf(lanesOf(A, "open"), "down")).toEqual({ kind: "ignored" })
  })
})

describe("stepsKeyHintOf", () => {
  it.each([
    ["レーンの並び", lanesOf(LANE_IDS[1]), ["開くレーン", "閉じる"]],
    ["決着したあとの並び", lanesOf(LANE_IDS[1], "open"), ["閉じる"]],
    ["開ける行のある工程表", sheetOf([stageOf("a", "closed")]), ["フェーズ", "閉じる"]],
    ["開ける行の無い工程表", EMPTY_SHEET, ["閉じる"]],
  ] as const)("%s の案内は、受けるキーの項と Esc だけ", (_name, diagrams, labels) => {
    expect(stepsKeyHintOf(diagrams).map((hint) => hint.label)).toEqual(labels)
    expect(stepsKeyMoveOf(diagrams, "up").kind === "ignored").toBe(labels.length === 1)
  })
})
