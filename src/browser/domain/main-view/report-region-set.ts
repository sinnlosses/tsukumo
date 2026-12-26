// `report` の値と所要時間から、本文の欄を組む。会話の画面の記録と、保存した1件の両方が読む。

import { reportChecksView } from "../../../shared/report/report-check-view.ts"
import {
  staticReportComponents,
  writtenReportView,
} from "../../../shared/report/report-static-component-list.ts"
import { tidyKeyFigures } from "../../../shared/report/report-tidy.ts"
import { NO_REPORT_VERIFICATION } from "../../../shared/report/report-verification.ts"
import type { ReportTiming } from "../../../shared/session/report-timing.ts"
import type { SessionRecord } from "../../../shared/session/session-record.ts"
import { isBlankText } from "../../../shared/utils/blank-text.ts"
import { changedFilesView } from "../report/changed-file-section.ts"
import { sectionDrawsAnything } from "../report/drawn-entry-markdown.ts"
import type { ReportImageSource } from "../report/report-image-source.ts"
import { phaseTimesView } from "../report/report-phase-time.ts"
import { a2uiReportView } from "./a2ui-report-view.ts"
import type { MainViewReportRegions } from "./main-view-shape.ts"
import { reportDrawnPieces } from "./report-drawn-piece-set.ts"

/** 欄を組むのに読む `report` の値。 */
export type ReportRegionsValues = Pick<
  Extract<SessionRecord, { readonly kind: "report" }>,
  | "conclusion"
  | "task"
  | "keyFigures"
  | "favor"
  | "checks"
  | "components"
  | "changeSummary"
  | "verification"
  | "map"
>

/**
 * `report` の引数を欄に組む。節は `components` から導く（`drawnReportOf`）。
 * 面（`a2ui`）には頭を結論・数のカード・合図の行（`checks`）・フェーズごとの所要時間と変更したファイル（`status`・`finalStatus`）に分けた値と、お願い（`favor`）も載せる。
 * 図は見出しの無い先頭の節として描き、図の番号は本文の図と通しで振られる。図が無ければ何も描かない。
 * フェーズごとの所要時間と検証の回数は `timing` の値で、所要時間は最終のときの頭にだけ描く。
 * `favorId` はお願いの欄の `id` で、合図の行の総括行にある印がそこへ飛ぶ。
 * 中身の無い節は欄にしない。
 * `conclusion` は、`task` のあるレポートでは `conclusion`、無いレポートでは `conclusion-lead` の値になる（`task` そのものは本文に組まない）。
 *
 * 節の並びはここで整形する（`tidyReportOutline`。記録は引数のまま持ち、描くたびに導く）。
 */
export function reportRegionsFrom(
  report: ReportRegionsValues,
  timing: ReportTiming,
  imageSource: ReportImageSource,
  favorId: string,
): MainViewReportRegions {
  const leadKind = report.task.kind === "task" ? "conclusion" : "conclusion-lead"
  const checks = reportChecksView(
    report.checks,
    timing.checkRuns,
    isBlankText(report.favor) ? { kind: "none" } : { kind: "favor", id: favorId },
  )
  const { drawn, layout } = reportDrawnPieces(report)
  const sections = drawn.sections.filter((section) => section.role !== "retrospective")
  return {
    kind: "regions",
    sections: sections.flatMap((section, id) => {
      const values = layout.values[id]
      return values === undefined || !sectionDrawsAnything(section.section, values)
        ? []
        : [{ id, heading: section.heading.trim() }]
    }),
    a2ui: a2uiReportView(
      staticReportComponents(report.components).components,
      writtenReportView(report.components, "operable"),
      drawn,
      layout,
      imageSource,
      {
        lead: isBlankText(report.conclusion)
          ? { kind: "none" }
          : { kind: leadKind, text: report.conclusion },
        keyFigures: tidyKeyFigures(report.keyFigures, report.checks),
        checks,
        status: {
          phaseTimes: { kind: "none" },
          changedFiles: { kind: "none" },
          verification: NO_REPORT_VERIFICATION,
        },
        finalStatus: {
          phaseTimes: phaseTimesView(timing.phaseTimes),
          changedFiles: changedFilesView(report.changeSummary),
          verification: report.verification,
          ...(report.map === undefined ? {} : { map: report.map }),
        },
      },
      { id: favorId, text: report.favor },
    ),
  }
}
