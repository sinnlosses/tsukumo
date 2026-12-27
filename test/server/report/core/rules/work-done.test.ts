import { describe, expect, it } from "vitest"

import { reportViolations } from "../../../../../src/server/report/core/rules/report-violation.ts"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { type ReportDraftInput, reportDraft } from "../../../../fixture/report-event.ts"

const rootOf = (workDone?: string): A2uiReportComponent => ({
  id: "root",
  component: "Report",
  children: ["sec"],
  ...(workDone === undefined ? {} : { workDone }),
})

const section: A2uiReportComponent = {
  id: "sec",
  component: "Section",
  heading: "",
  children: [],
}

const task: ReportDraftInput["task"] = {
  kind: "task",
  id: "T-1",
  name: "架空の作業",
  outcome: "finished",
  genre: "unspecified",
}

const workDoneViolationsOf = (input: ReportDraftInput, workDone?: string) =>
  reportViolations(reportDraft({ ...input, components: [rootOf(workDone), section] })).filter(
    (violation) => violation.kind === "work-done-without-task",
  )

describe("task の無いレポートのしたこと（workDone）", () => {
  it("task が無く workDone があると違反にする", () => {
    expect(workDoneViolationsOf({}, "架空の定義を直した。")).toEqual([
      { kind: "work-done-without-task", count: 1 },
    ])
  })

  it("task が無くても、workDone が空白だけなら違反にしない", () => {
    expect(workDoneViolationsOf({}, "  ")).toEqual([])
  })

  it("task が無く workDone を省くと違反にしない", () => {
    expect(workDoneViolationsOf({})).toEqual([])
  })

  it("task があれば workDone を違反にしない", () => {
    expect(workDoneViolationsOf({ task }, "架空の定義を直した。")).toEqual([])
  })
})
