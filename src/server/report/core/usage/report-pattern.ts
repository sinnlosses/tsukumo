// 報告のパターンを、主役の欄の種類・図を置かない理由・終わり方から導く。本文と部品の中身は読まない。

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
  return PATTERN_OF_FIGURE_KIND[figure.kind]
}

type PlacedFigureKind = Exclude<ReportFigureDeclaration["kind"], "none">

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
} as const satisfies Record<PlacedFigureKind, ReportPattern>
