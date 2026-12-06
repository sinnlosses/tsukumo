import {
  type ReportUsageEntry,
  reportUsageEntryOf,
} from "../../src/server/report/core/usage/report-usage.ts"
import type { ReportCalledEvent } from "../../src/shared/session/session-event.ts"
import { type LegacySectionInput, reportOfSections } from "./report-event.ts"

/** 固定のセッションと時刻で `reportUsageEntryOf` を呼ぶ。 */
export function usageEntryOf(
  event: ReportCalledEvent,
  mainReadImageFile = false,
): ReportUsageEntry {
  return reportUsageEntryOf(event, "claude-session-1", 1_000, mainReadImageFile)
}

/** 節を1つだけ持つ `report` の記録を `usageEntryOf` に渡す。 */
export function usageEntryOfBlocks(
  blocks: readonly unknown[],
  mainReadImageFile = false,
): ReportUsageEntry {
  const sections: readonly LegacySectionInput[] = [{ heading: "", blocks }]
  return usageEntryOf(reportOfSections(sections), mainReadImageFile)
}

/** 記録の書き込みの関数のテストが使う、架空の `report` 1件ぶん。 */
export function reportUsageEntry(
  when: number,
  sessionId = "claude-session-1",
  figure: ReportUsageEntry["figure"] = { figureKind: "none", noneReason: "short-answer" },
): ReportUsageEntry {
  return {
    at: when,
    sessionId,
    figure,
    pattern: "answer",
    shapeTags: {
      sectionShapeTags: ["cause", "unspecified"],
      sectionBlockKinds: [["table"], ["text"]],
      forbiddenShapeSectionCount: 1,
      forbiddenShapeBlocks: [{ shapeTag: "cause", blockKind: "table", count: 1 }],
    },
    blockKinds: ["text", "table"],
    blockFields: ["tableChange"],
    notations: ["list"],
    containedNotations: [],
    escapeNotations: [],
    componentNames: ["Table", "Markdown"],
    parameterCount: 0,
    expressionPropCount: 0,
    markdownNotationKinds: ["quote"],
    unknownBlockCount: 0,
    brokenFenceCount: 0,
    listStyles: ["bullet"],
    mermaidKinds: [],
    hasModifiedFiles: true,
    hasComparisonOrImage: false,
    forTask: true,
    hasFigure: true,
    readImageWithoutImageBlock: false,
    emphasisCount: 0,
    graphEdgeCount: 0,
    graphUnlabeledEdgeCount: 0,
    graphNodeCount: 0,
    hasUnverifiedCheck: false,
    hasHowToVerify: false,
    taskGenre: "decision",
    taskOutcome: "finished",
    hasFavor: false,
    hasSourceReference: true,
    shortTable: true,
    hasKeyFigures: false,
    conclusionNumbersWithoutKeyFigures: true,
    argumentChars: { total: 1200, fields: { conclusion: 40, sections: 900 } },
    inheritedFields: ["favor", "closing"],
    predicateCounts: { wagoVerbCount: 0, sahenCount: 0 },
    measuredWordSpellings: [],
  }
}
