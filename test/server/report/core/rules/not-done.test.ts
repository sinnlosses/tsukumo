import { describe, expect, it } from "vitest"

import { reportViolations } from "../../../../../src/server/report/core/rules/report-violation.ts"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { type ReportDraftInput, reportDraft } from "../../../../fixture/report-event.ts"

const rootOf = (notDone?: readonly string[]): A2uiReportComponent => ({
  id: "root",
  component: "Report",
  children: ["sec"],
  ...(notDone === undefined ? {} : { notDone: [...notDone] }),
})

const section: A2uiReportComponent = {
  id: "sec",
  component: "Section",
  heading: "",
  children: ["p"],
}

const paragraph: A2uiReportComponent = {
  id: "p",
  component: "Paragraph",
  text: "架空の文。",
  fold: "",
  aside: "",
}

const task: ReportDraftInput["task"] = {
  kind: "task",
  id: "T-1",
  name: "架空の作業",
  outcome: "finished",
  genre: "unspecified",
}

type HaltPointPart = Extract<A2uiReportComponent, { readonly component: "HaltPoint" }>

const haltPointOf = (steps: HaltPointPart["steps"]): A2uiReportComponent => ({
  id: "hp",
  component: "HaltPoint",
  stoppedAt: "架空の移行",
  cause: "架空の重複したキー",
  evidence: "架空の記録の 12 行目",
  kept: [],
  reverted: [],
  needs: "架空の重複の扱いの決定",
  steps,
  fold: "",
  aside: "",
})

const haltSection: A2uiReportComponent = {
  id: "sec",
  component: "Section",
  heading: "",
  children: ["hp"],
}

const threeSteps: HaltPointPart["steps"] = [
  { name: "架空の定義", state: "done" },
  { name: "架空の移行", state: "stopped" },
  { name: "架空の索引", state: "todo" },
]

const omittedOf = (input: ReportDraftInput) =>
  reportViolations(reportDraft(input)).filter((violation) => violation.kind === "omitted-not-done")

const repeatedHaltStepsOf = (notDone: readonly string[], haltPoint: A2uiReportComponent) =>
  reportViolations(
    reportDraft({ task, components: [rootOf(notDone), haltSection, haltPoint] }),
  ).filter((violation) => violation.kind === "not-done-repeats-halt-step")

describe("やっていないこと（notDone）の省き", () => {
  it("task があって notDone を省くと、1件として数える", () => {
    expect(omittedOf({ task, components: [rootOf(), section, paragraph] })).toEqual([
      { kind: "omitted-not-done", count: 1 },
    ])
  })

  it("空の並びを渡せば数えない", () => {
    expect(omittedOf({ task, components: [rootOf([]), section, paragraph] })).toEqual([])
  })

  it("task が無いレポートで省いても数えない", () => {
    expect(omittedOf({ components: [rootOf(), section, paragraph] })).toEqual([])
  })
})

describe("やっていないこと（notDone）と停止の状況（HaltPoint）の段階の重複", () => {
  it("未着手の段階の名前を含む項目を1件ずつ数える", () => {
    expect(
      repeatedHaltStepsOf(["架空の索引の作成", "架空の別の作業"], haltPointOf(threeSteps)),
    ).toEqual([{ kind: "not-done-repeats-halt-step", count: 1 }])
  })

  it("済んだ段階の名前だけを含む項目は数えない", () => {
    expect(repeatedHaltStepsOf(["架空の定義の見直し"], haltPointOf(threeSteps))).toEqual([])
  })

  it("steps の無い HaltPoint では、停止位置の名前を含む項目も数えない", () => {
    expect(repeatedHaltStepsOf(["架空の移行の続き"], haltPointOf([]))).toEqual([])
  })
})
