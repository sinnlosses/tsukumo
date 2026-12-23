// `report` の記録の部品の一覧から、描く節の並びと、そのセクションの部品の値を導く。

import type { DrawnReport } from "../../../shared/report/report-drawn-outline.ts"
import { drawnReportOf } from "../../../shared/report/report-drawn-outline.ts"
import { staticReportComponents } from "../../../shared/report/report-static-component-list.ts"
import type { SessionRecord } from "../../../shared/session/session-record.ts"
import type { ReportImageSource } from "../report/report-image-markdown.ts"
import { type ReportLeafLayout, reportLeafLayoutOf } from "../report/report-leaf-value.ts"

type ReportRecord = Extract<SessionRecord, { readonly kind: "report" }>

export type ReportDrawnPieces = {
  readonly drawn: DrawnReport
  readonly layout: ReportLeafLayout
  readonly imageSource: ReportImageSource
}

export function reportDrawnPieces(report: ReportRecord): ReportDrawnPieces {
  const drawn = drawnReportOf(
    staticReportComponents(report.components).components,
    report.conclusion,
    "whole",
  )
  const layout = reportLeafLayoutOf(drawn.sections.map((section) => section.section))
  const imageSource = {
    kind: "shelved",
    toolUseId: report.toolUseId,
    sizes: report.imageSizes,
    unshelved: report.unshelvedImages,
  } as const
  return { drawn, layout, imageSource }
}
