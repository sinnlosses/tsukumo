import { describe, expect, it } from "vitest"

import {
  isReportTitleHeading,
  outlineReportOf,
} from "../../../../../../src/browser/components/page/conversation/domain/outline-report-row.ts"
import {
  isInterimStep,
  type MainViewLaneMark,
  type MainViewDraft,
  type MainViewPhaseLabel,
  type MainViewStep,
  type MainViewTurn,
} from "../../../../../../src/browser/domain/main-view/main-view-shape.ts"
import type { ReportTask } from "../../../../../../src/shared/report/report-task.ts"
import { STAGED_PARTS } from "../../../../../fixture/a2ui-component.ts"
import { partsDraftOf, WRITING_DRAFT } from "../../../../../fixture/a2ui-draft.ts"
import { checkedLaneTaskId } from "../../../../../fixture/lane.ts"
import { noRootA2ui } from "../../../../../fixture/main-view-entry.ts"

function textStep(
  id: number,
  firstLine: string,
  task: ReportTask,
  final: boolean,
  finishedPhase: MainViewPhaseLabel = { kind: "none" },
): MainViewStep {
  return {
    id,
    body: {
      kind: "text",
      report: {
        kind: "regions",
        sections: [],
        a2ui: noRootA2ui(),
      },
      firstLine,
      task,
      finishedPhase,
      changeSummary: { kind: "none" },
    },
    origin: { kind: "tool-report", toolUseId: "toolu_fictional" },
    mark: final ? "final" : "interim-kept",
    actions: [],
    asides: [],
  }
}

function turnOf(
  steps: readonly MainViewStep[],
  drafts: readonly MainViewDraft[] = [],
): MainViewTurn {
  return {
    id: 0,
    request: undefined,
    steps,
    hasInterimReport: steps.some(isInterimStep),
    droppedCount: 0,
    failure: { kind: "none" },
    drafts,
    renewed: [],
  }
}

function draftOf(): MainViewDraft {
  return partsDraftOf("toolu_draft", STAGED_PARTS, WRITING_DRAFT)
}

const NO_TASK = { kind: "none" } as const satisfies ReportTask
const TASK = {
  kind: "task",
  id: "fictional-task",
  name: "架空のタスクの名前",
  outcome: "finished",
  genre: "work",
} as const satisfies ReportTask

describe("outlineReportOf", () => {
  it("最終レポートがあれば、中間より最終を選んでラベルを final にする", () => {
    const interim = textStep(0, "中間の先頭行", NO_TASK, false)
    const closed = textStep(1, "最終の先頭行", NO_TASK, true)

    expect(outlineReportOf(turnOf([interim, closed]))).toEqual({
      kind: "report",
      label: "final",
      title: "最終の先頭行",
    })
  })

  it("最終が無ければ最後の本文を選んでラベルを interim にする", () => {
    const first = textStep(0, "一つ目", NO_TASK, false)
    const last = textStep(1, "二つ目", NO_TASK, false)

    expect(outlineReportOf(turnOf([first, last]))).toEqual({
      kind: "report",
      label: "interim",
      title: "二つ目",
    })
  })

  it("タスクのレポートでは、題が先頭行ではなくタスクの名前になる", () => {
    const closed = textStep(0, "先頭行", TASK, true)

    expect(outlineReportOf(turnOf([closed]))).toEqual({
      kind: "report",
      label: "final",
      title: "架空のタスクの名前",
    })
  })

  it("レーンの中間レポートでは、題の頭にそのレーンのタスク ID が付く（レーンが無ければ今のまま）", () => {
    const phase = (lane?: MainViewLaneMark): MainViewPhaseLabel => ({
      kind: "phase",
      label: "1/3 架空のフェーズ",
      duration: { kind: "unknown" },
      skipped: false,
      ...(lane === undefined ? {} : { lane }),
    })
    const lane = { taskId: checkedLaneTaskId("T-q1"), edge: "solid" } as const

    expect(
      outlineReportOf(turnOf([textStep(0, "本 1/3 架空", NO_TASK, false, phase(lane))])),
    ).toMatchObject({ label: "interim", title: "T-q1 · 本 1/3 架空" })
    expect(
      outlineReportOf(turnOf([textStep(0, "本 1/3 架空", NO_TASK, false, phase())])),
    ).toMatchObject({ title: "本 1/3 架空" })
  })

  it("先頭行の空白の並びは1つに詰める", () => {
    expect(outlineReportOf(turnOf([textStep(0, "  あ \t い  ", NO_TASK, true)]))).toMatchObject({
      title: "あ い",
    })
  })

  it("本文が無い・題にできる字が無いやり取りは行を出さない", () => {
    expect(outlineReportOf(turnOf([]))).toEqual({ kind: "none" })
    expect(outlineReportOf(turnOf([textStep(0, "  ", NO_TASK, true)]))).toEqual({ kind: "none" })
  })

  it("草稿は目次の材料にならない（草稿だけのやり取りは行を出さず、本文があれば本文から選ぶ）", () => {
    expect(outlineReportOf(turnOf([], [draftOf()]))).toEqual({ kind: "none" })
    expect(
      outlineReportOf(turnOf([textStep(0, "中間の先頭行", NO_TASK, false)], [draftOf()])),
    ).toEqual({ kind: "report", label: "interim", title: "中間の先頭行" })
  })
})

describe("isReportTitleHeading", () => {
  it("題と見出しの字が同じなら真、違えば偽", () => {
    expect(isReportTitleHeading("架空の見出し", "架空の見出し")).toBe(true)
    expect(isReportTitleHeading("架空のタスクの名前", "架空の見出し")).toBe(false)
    expect(isReportTitleHeading("T-q1 · 架空の見出し", "架空の見出し")).toBe(false)
  })

  it("見出しの空白の並びは、題と同じように1つに詰めて比べる", () => {
    expect(isReportTitleHeading("あ い", "あ \t い")).toBe(true)
  })

  it("先頭行の長さで切れた題は、同じ見出しから切った字とみなす", () => {
    const heading = "あ".repeat(50)

    expect(isReportTitleHeading(`${"あ".repeat(40)}…`, heading)).toBe(true)
    expect(isReportTitleHeading(`${"あ".repeat(20)}…`, heading)).toBe(false)
  })
})
