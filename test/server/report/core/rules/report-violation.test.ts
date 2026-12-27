import { keys, omit } from "remeda"
import { describe, expect, it } from "vitest"

import { isBlockViolation } from "../../../../../src/server/report/core/rules/block.ts"
import { isCheckViolation } from "../../../../../src/server/report/core/rules/check.ts"
import { isCitationViolation } from "../../../../../src/server/report/core/rules/citation.ts"
import type { ReportDraft } from "../../../../../src/server/report/core/rules/draft.ts"
import { isFigureViolation } from "../../../../../src/server/report/core/rules/figure.ts"
import { isNotDoneViolation } from "../../../../../src/server/report/core/rules/not-done.ts"
import { REPORT_PROCEDURE_REJECTIONS } from "../../../../../src/server/report/core/rules/procedure-rejection.ts"
import { isProseViolation } from "../../../../../src/server/report/core/rules/prose.ts"
import { REPORT_REJECTION_MODES } from "../../../../../src/server/report/core/rules/rejection-mode.ts"
import { reportViolations } from "../../../../../src/server/report/core/rules/report-violation.ts"
import { isTemplateViolation } from "../../../../../src/server/report/core/rules/template.ts"
import { isTermNoteViolation } from "../../../../../src/server/report/core/rules/term-note.ts"
import { isWorkDoneViolation } from "../../../../../src/server/report/core/rules/work-done.ts"
import {
  draft,
  kinds,
  mermaid,
  note,
  reportDraftText,
} from "../../../../fixture/report-draft-block.ts"

describe("違反の種類の持ち主", () => {
  it("全部の種類が、ちょうど 1 つの家族に持たれる", () => {
    const owners = [
      isProseViolation,
      isBlockViolation,
      isFigureViolation,
      isCheckViolation,
      isNotDoneViolation,
      isWorkDoneViolation,
      isTemplateViolation,
      isCitationViolation,
      isTermNoteViolation,
    ]

    expect(
      keys(omit(REPORT_REJECTION_MODES, REPORT_PROCEDURE_REJECTIONS)).filter(
        (kind) => owners.filter((owns) => owns({ kind })).length !== 1,
      ),
    ).toEqual([])
  })
})

describe("reportViolations の並び", () => {
  it("文章・塊・図・checks・やっていないこと・雛形の順に違反が並ぶ", () => {
    const base = draft(
      [reportDraftText("架空。"), note(), mermaid("flowchart TD\nA --> B")],
      ["架空の 3 件が 2 層で 5 分遅い。", "二つ目。", "三つ目。"],
    )
    const report: ReportDraft = {
      ...base,
      checks: [
        {
          status: "unobserved",
          label: "架空の確認",
          figure: "",
          command: "",
          detail: "",
          howToVerify: "",
        },
      ],
      task: {
        kind: "task",
        id: "T-1",
        name: "架空の作業",
        outcome: "finished",
        genre: "diagnosis",
      },
    }

    expect(kinds(report)).toEqual(["unknown-mermaid", "unobserved-without-how", "template-miss"])
    expect(reportViolations(report).length).toBe(3)
  })
})
