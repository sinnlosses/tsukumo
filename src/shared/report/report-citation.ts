// 本文の印 `{{cite: …}}` を置ける欄の読み方と、根の `sources`（出典の一覧）の読み出し。

import { unique } from "remeda"

import type { A2uiReportComponent } from "./a2ui-report-catalog.ts"
import { parseInlineMarks } from "./inline-mark.ts"
import { tableRowTexts } from "./report-block-comparison.ts"
import { claimsInCertaintyOrder } from "./report-block-prose.ts"
import type { ReportOutlineLeaf } from "./report-outline.ts"
import type { ReportSource } from "./report-source.ts"

/** 根の `Report` の `sources`。無ければ空。 */
export function reportSourcesOf(
  components: readonly A2uiReportComponent[],
): readonly ReportSource[] {
  return components.find((part) => part.component === "Report")?.sources ?? []
}

/** {@link citableTexts} が読む欄を、書き手への文に並べた句。 */
export const CITABLE_FIELDS_PHRASE =
  "Paragraph の text・Table のセルと行の詳細・ItemList の項目の text・Claims の claim・basis・source・CauseChain の症状・段・対処の text と evidence・Procedure の手順の detail と対処の remedy"

/** 内容部品のうち `cite` を置ける欄の文字を、欄の順に並べる。置けない部品は空。 */
export function citableTexts(leaf: ReportOutlineLeaf): readonly string[] {
  switch (leaf.component) {
    case "Paragraph":
      return [leaf.text]
    case "Table":
      return leaf.rows.flatMap(tableRowTexts)
    case "ItemList":
      return leaf.items.map((item) => item.text)
    case "Claims":
      return claimsInCertaintyOrder(leaf.items).flatMap((item) => [
        item.claim,
        item.basis,
        item.source,
      ])
    case "CauseChain":
      return [leaf.symptom, ...leaf.links, ...(leaf.fix === undefined ? [] : [leaf.fix])].flatMap(
        (row) => [row.text, row.evidence],
      )
    case "Procedure":
      return leaf.steps.flatMap((step) => [
        step.detail,
        ...step.failures.map((failure) => failure.remedy),
      ])
    default:
      return []
  }
}

/** 描く順に並べた内容部品の置ける欄から、`cite` の id を初出の順に重複なく返す。 */
export function citedSourceIds(leaves: readonly ReportOutlineLeaf[]): readonly string[] {
  return unique(leaves.flatMap(citableTexts).flatMap(citeIdsOf))
}

/** 文字の中の `cite` の印の数。 */
export function citeCount(text: string): number {
  return parseInlineMarks(text).filter(
    (segment) => segment.kind === "mark" && segment.mark.kind === "cite",
  ).length
}

/** 文字から `cite` の印だけを取り除く。ほかの印・壊れた印・inline code の中は残る。 */
export function withoutCiteMarks(text: string): string {
  return parseInlineMarks(text)
    .map((segment) => {
      if (segment.kind !== "mark") return segment.text
      return segment.mark.kind === "cite" ? "" : segment.source
    })
    .join("")
}

/** 内容部品ごとの、`cite` を置ける欄の道（配列の添字は含めず `.` で継ぐ）。{@link citableTexts} と同じ欄を指す。 */
export function citableFieldPaths(component: string): readonly string[] {
  switch (component) {
    case "Paragraph":
      return ["text"]
    case "ItemList":
      return ["items.text"]
    case "Table":
      return ["rows"]
    case "Claims":
      return ["items"]
    case "CauseChain":
      return ["symptom", "links", "fix"]
    case "Procedure":
      return ["steps.detail", "steps.failures.remedy"]
    default:
      return []
  }
}

/** 文字の中の `cite` の id を出た順に（重複も含めて）返す。 */
function citeIdsOf(text: string): readonly string[] {
  return parseInlineMarks(text).flatMap((segment) =>
    segment.kind === "mark" && segment.mark.kind === "cite" ? segment.mark.ids : [],
  )
}
