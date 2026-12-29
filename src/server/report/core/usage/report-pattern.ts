// 報告のパターンを、主役の欄の申告（`reportFigureOf` が畳んだ値）・図を置かない理由・終わり方から導く。本文は読まない。

import type { LeadFigureKind } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { ReportFigureDeclaration } from "../../../../shared/report/report-outline.ts"
import type { ReportTaskOutcome } from "../../../../shared/report/report-task.ts"

export const REPORT_PATTERNS = [
  "halt",
  "diagnosis",
  "decision",
  "proposal",
  "research",
  "measurement",
  "tasks",
  "review",
  "procedure",
  "change",
  "structure",
  "timeline",
  "answer",
  "none",
] as const

export type ReportPattern = (typeof REPORT_PATTERNS)[number]

/** 導出の表は ADR 0112 論点 4。終わり方の `stopped` は主役の種類より先に当てる。 */
export function reportPatternOf(
  figure: ReportFigureDeclaration,
  outcome: ReportTaskOutcome | "none",
): ReportPattern {
  if (outcome === "stopped") {
    return "halt"
  }
  if (figure.kind === "none") {
    return figure.reason === "short-answer" ? "answer" : "none"
  }
  if (figure.kind === "optionCompare") {
    return figure.decided ? "decision" : "proposal"
  }
  return PATTERN_OF_FIGURE_KIND[figure.kind]
}

const PATTERN_OF_FIGURE_KIND = {
  chart: "measurement",
  plot: "measurement",
  stats: "measurement",
  compare: "change",
  image: "change",
  graph: "structure",
  mermaid: "structure",
  svg: "structure",
  timeline: "timeline",
  decisions: "decision",
  shots: "change",
  samples: "measurement",
  causeChain: "diagnosis",
  claims: "research",
  haltPoint: "halt",
  procedure: "procedure",
  taskGraph: "tasks",
  reviewFindings: "review",
  table: "measurement",
} as const satisfies Record<Exclude<LeadFigureKind, "optionCompare">, ReportPattern>
