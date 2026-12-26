import { describe, expect, it } from "vitest"

import { mainViewEntries } from "../../../../src/browser/domain/main-view/main-view-entry.ts"
import { reportRegionsFrom } from "../../../../src/browser/domain/main-view/report-region-set.ts"
import { reportTimingOf } from "../../../../src/shared/session/report-timing.ts"
import type { SessionRecord } from "../../../../src/shared/session/session-record.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import { reportRecord, requestRecord } from "../../../fixture/session-record.ts"

/** 保存した値（記録の欄と所要時間）から組む欄が、会話の画面の欄と同じになることを測る。値は架空。 */

function fictionalReport(): Extract<SessionRecord, { readonly kind: "report" }> {
  const record = reportRecord("架空の結論", {
    checks: [
      {
        status: "ok",
        label: "架空の検査",
        figure: "",
        command: "fictional check",
        detail: "",
        howToVerify: "",
      },
    ],
  })
  if (record.kind !== "report") {
    throw new Error("report の記録を作れていない")
  }
  return { ...record, favor: "架空のお願い" }
}

describe("reportRegionsFrom", () => {
  it("同じ値を渡すと、会話の画面と同じ欄になる", () => {
    const report = fictionalReport()
    const records = [requestRecord(), report]
    const conversation = mainViewEntries({ ...INITIAL_SESSION_STATE, records }).find(
      (entry) => entry.kind === "report",
    )

    const regions = reportRegionsFrom(
      report,
      reportTimingOf(records, report),
      {
        kind: "shelved",
        toolUseId: report.toolUseId,
        sizes: report.imageSizes,
        unshelved: report.unshelvedImages,
      },
      `favor-${report.toolUseId}`,
    )

    expect(conversation?.kind === "report" ? conversation.regions : undefined).toStrictEqual(
      regions,
    )
  })
})
