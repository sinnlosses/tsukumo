// `report` の塊の使われ方の記録を `~/.tsukumo/report-usage/<YYYY-MM-DD>.jsonl` に書く。
// 読むのは tsukumo の外の集計スクリプトだけなので、読み口は持たない。

import {
  createDatedRecordLog,
  type DatedRecordLifecycle,
} from "../../adapter/lib/dated-record-log.ts"
import { isoWithOffset, localDateKey } from "../../adapter/local-time.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"
import {
  REPORT_SCHEMA,
  REPORT_USAGE_FORMAT_VERSION,
  gateRefusalRecordSchema,
  reportFollowUpRecordSchema,
  type ReportRejectionRecord,
  reportRejectionRecordSchema,
  type ReportUsageDriver,
  type ReportUsageRecord,
  reportUsageRecordSchema,
  speechCountRecordSchema,
  type SpeechRejectionRecord,
  speechRejectionRecordSchema,
} from "../core/usage/report-usage-record.ts"
import {
  nextCallOfAccepted,
  nextCallOfRejected,
  type ReportNextCall,
  type ReportRejectionEntry,
  type ReportUsageEntry,
  type ReportUsageLog,
  type SpeechRejectionEntry,
} from "../core/usage/report-usage.ts"

export function reportUsageDir(): string {
  return tsukumoHomePath("reportUsage")
}

/** 疑似セッションは記録を書かないので、書く行の駆動はいつも `sdk`。 */
const RECORDED_DRIVER = "sdk" satisfies ReportUsageDriver

/**
 * `root` はテストがホームを汚さないために差し替える。
 */
export function createReportUsageLog(
  root: string = reportUsageDir(),
): ReportUsageLog & DatedRecordLifecycle {
  const log = createDatedRecordLog(
    {
      schema: reportUsageRecordSchema
        .or(reportRejectionRecordSchema)
        .or(reportFollowUpRecordSchema)
        .or(speechRejectionRecordSchema)
        .or(speechCountRecordSchema)
        .or(gateRefusalRecordSchema),
      retentionDays: undefined,
    },
    root,
  )
  // 差し戻しの行は次の呼び出しが分かるまで書かず、セッションごとに1件だけ待たせる。閉じるときは次が無いまま書く。
  const pending = new Map<string, ReportRejectionEntry>()
  const writeRejection = (entry: ReportRejectionEntry, nextCall?: ReportNextCall) => {
    log.append(localDateKey(entry.at), [toRejectionRecord(entry, nextCall)])
  }
  const settle = (sessionId: string, nextCall?: ReportNextCall) => {
    const waiting = pending.get(sessionId)
    if (waiting !== undefined) {
      pending.delete(sessionId)
      writeRejection(waiting, nextCall)
    }
  }
  // 受け付けた `report` がまだ次の依頼を迎えていないセッション。
  const awaitingFollowUp = new Set<string>()
  const settleAll = () => {
    for (const sessionId of pending.keys()) {
      settle(sessionId, undefined)
    }
  }
  return {
    append: (entry) => {
      settle(entry.sessionId, nextCallOfAccepted(entry))
      awaitingFollowUp.add(entry.sessionId)
      log.append(localDateKey(entry.at), [toRecord(entry)])
    },
    appendRejection: (entry) => {
      if (entry.mode === "count") {
        writeRejection(entry, undefined)
        return
      }
      settle(entry.sessionId, nextCallOfRejected(entry))
      pending.set(entry.sessionId, entry)
    },
    appendFollowUp: (entry) => {
      if (!awaitingFollowUp.delete(entry.sessionId)) {
        return
      }
      log.append(localDateKey(entry.at), [
        {
          v: REPORT_USAGE_FORMAT_VERSION,
          kind: "followed",
          at: isoWithOffset(entry.at),
          sessionId: entry.sessionId,
          driver: RECORDED_DRIVER,
          restated: entry.restated,
        },
      ])
    },
    appendSpeechRejection: (entry) => {
      log.append(localDateKey(entry.at), [toSpeechRejectionRecord(entry)])
    },
    appendGateRefusal: (entry) => {
      log.append(localDateKey(entry.at), [
        {
          v: REPORT_USAGE_FORMAT_VERSION,
          kind: "gate-refused",
          at: isoWithOffset(entry.at),
          sessionId: entry.sessionId,
          driver: RECORDED_DRIVER,
          source: entry.source,
          reason: entry.reason,
          role: entry.role,
          mode: entry.mode,
        },
      ])
    },
    appendSpeechCount: (entry) => {
      log.append(localDateKey(entry.at), [
        {
          v: REPORT_USAGE_FORMAT_VERSION,
          kind: "speech-counted",
          at: isoWithOffset(entry.at),
          sessionId: entry.sessionId,
          driver: RECORDED_DRIVER,
          measuredWordSpellings: entry.measuredWordSpellings,
        },
      ])
    },
    ...log.lifecycle,
    flush: () => {
      settleAll()
      return log.lifecycle.flush()
    },
    close: () => {
      settleAll()
      return log.lifecycle.close()
    },
  }
}

function toRejectionRecord(
  entry: ReportRejectionEntry,
  nextCall?: ReportNextCall,
): ReportRejectionRecord {
  return {
    v: REPORT_USAGE_FORMAT_VERSION,
    kind: entry.mode === "reject" ? "rejected" : "counted",
    at: isoWithOffset(entry.at),
    sessionId: entry.sessionId,
    driver: RECORDED_DRIVER,
    reasons: entry.reasons,
    argumentChars: entry.argumentChars,
    inheritedFields: entry.inheritedFields,
    reportSchema: REPORT_SCHEMA,
    ...(nextCall === undefined ? {} : { nextCall }),
    ...(entry.toolErrorFields.length === 0 ? {} : { toolErrorFields: entry.toolErrorFields }),
    ...(entry.plainWordSpellings.length === 0
      ? {}
      : { plainWordSpellings: entry.plainWordSpellings }),
  }
}

function toSpeechRejectionRecord(entry: SpeechRejectionEntry): SpeechRejectionRecord {
  return {
    v: REPORT_USAGE_FORMAT_VERSION,
    kind: "speech-rejected",
    at: isoWithOffset(entry.at),
    sessionId: entry.sessionId,
    driver: RECORDED_DRIVER,
    reason: entry.reason,
    ...(entry.plainWordSpellings.length === 0
      ? {}
      : { plainWordSpellings: entry.plainWordSpellings }),
  }
}

function toRecord(entry: ReportUsageEntry): ReportUsageRecord {
  return {
    v: REPORT_USAGE_FORMAT_VERSION,
    at: isoWithOffset(entry.at),
    sessionId: entry.sessionId,
    driver: RECORDED_DRIVER,
    ...entry.figure,
    ...entry.shapeTags,
    blockKinds: entry.blockKinds,
    blockFields: entry.blockFields,
    notations: entry.notations,
    containedNotations: entry.containedNotations,
    escapeNotations: entry.escapeNotations,
    componentNames: entry.componentNames,
    parameterCount: entry.parameterCount,
    expressionPropCount: entry.expressionPropCount,
    markdownNotationKinds: entry.markdownNotationKinds,
    unknownBlockCount: entry.unknownBlockCount,
    brokenFenceCount: entry.brokenFenceCount,
    listStyles: entry.listStyles,
    mermaidKinds: entry.mermaidKinds,
    hasModifiedFiles: entry.hasModifiedFiles,
    hasComparisonOrImage: entry.hasComparisonOrImage,
    forTask: entry.forTask,
    hasFigure: entry.hasFigure,
    readImageWithoutImageBlock: entry.readImageWithoutImageBlock,
    emphasisCount: entry.emphasisCount,
    graphEdgeCount: entry.graphEdgeCount,
    graphUnlabeledEdgeCount: entry.graphUnlabeledEdgeCount,
    graphNodeCount: entry.graphNodeCount,
    hasUnverifiedCheck: entry.hasUnverifiedCheck,
    hasHowToVerify: entry.hasHowToVerify,
    taskGenre: entry.taskGenre,
    taskOutcome: entry.taskOutcome,
    pattern: entry.pattern,
    hasFavor: entry.hasFavor,
    hasSourceReference: entry.hasSourceReference,
    shortTable: entry.shortTable,
    hasKeyFigures: entry.hasKeyFigures,
    conclusionNumbersWithoutKeyFigures: entry.conclusionNumbersWithoutKeyFigures,
    argumentChars: entry.argumentChars,
    inheritedFields: entry.inheritedFields,
    reportSchema: REPORT_SCHEMA,
    predicateCounts: entry.predicateCounts,
    measuredWordSpellings: entry.measuredWordSpellings,
  }
}
