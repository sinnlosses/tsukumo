// 保存した1件から、会話の画面の最終レポートと同じ形の本文を組む。

import type { ArchivedReport } from "../../../../../../../shared/session/report-archive.ts"
import { finalReportBody } from "../../../../../../domain/main-view/main-view-report-body.ts"
import type { MainViewReportBody } from "../../../../../../domain/main-view/main-view-shape.ts"
import { reportRegionsFrom } from "../../../../../../domain/main-view/report-region-set.ts"

/** お願いの欄の `id` は、隠れて DOM に残る会話の画面の本文と重ならない綴りにする。 */
export function archivedReportBody(report: ArchivedReport): MainViewReportBody {
  const { content } = report
  return finalReportBody(
    reportRegionsFrom(
      { ...content, conclusion: report.conclusion, task: report.task },
      report.timing,
      {
        kind: "archived",
        id: report.id,
        images: report.images,
        unshelved: content.unshelvedImages,
      },
      `favor-archive-${report.id}`,
    ),
  )
}
