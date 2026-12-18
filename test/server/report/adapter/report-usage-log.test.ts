import { readdirSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"
import { z } from "zod"

import { createReportUsageLog } from "../../../../src/server/report/adapter/report-usage-log.ts"
import {
  REPORT_USAGE_FORMAT_VERSION,
  reportRejectionRecordSchema,
  reportUsageRecordSchema,
  gateRefusalRecordSchema,
  speechCountRecordSchema,
  speechRejectionRecordSchema,
} from "../../../../src/server/report/core/usage/report-usage-record.ts"
import type { SpeechWordingRejectionReason } from "../../../../src/shared/session/session-event-speech.ts"
import { keysOf, readJsonLines } from "../../../fixture/jsonl.ts"
import { expectEveryFieldKept } from "../../../fixture/record-field.ts"
import { reportUsageEntry as entry } from "../../../fixture/report-usage-entry.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("report-usage")

/** 書き込み先（本物の `~/.tsukumo/report-usage` の代わり）。 */
function root(): string {
  return join(dir(), "report-usage")
}

/** ある日のローカル時刻のエポックミリ秒（日をまたぐ心配をしない値）。 */
function at(hour: number, minute: number, day = 22): number {
  return Temporal.ZonedDateTime.from({
    year: 2026,
    month: 9,
    day,
    hour,
    minute,
    second: 0,
    timeZone: Temporal.Now.timeZoneId(),
  }).epochMilliseconds
}

function readLines(fileName: string): unknown[] {
  return readJsonLines(join(root(), fileName))
}

describe("createReportUsageLog の直後の依頼", () => {
  const followUp = (restated: boolean, minute: number) =>
    ({ at: at(9, minute), sessionId: "claude-session-1", restated }) as const

  it("受け付けた report のあとの依頼は、真偽だけの followed の行になる", async () => {
    const log = createReportUsageLog(root())
    log.append(entry(at(9, 0)))
    log.appendFollowUp(followUp(true, 5))
    await log.flush()

    const lines = readLines("2026-09-22.jsonl")
    expect(lines).toHaveLength(2)
    expect(lines[1]).toEqual({
      v: REPORT_USAGE_FORMAT_VERSION,
      kind: "followed",
      at: expect.any(String),
      sessionId: "claude-session-1",
      driver: "sdk",
      restated: true,
    })
  })

  it("report が先に無い依頼と、同じ report への2度目の依頼は書かない", async () => {
    const log = createReportUsageLog(root())
    log.appendFollowUp(followUp(false, 1))
    log.append(entry(at(9, 2)))
    log.appendFollowUp(followUp(false, 3))
    log.appendFollowUp(followUp(true, 4))
    await log.flush()

    expect(readLines("2026-09-22.jsonl")).toHaveLength(2)
  })
})

describe("createReportUsageLog", () => {
  it("日付ごとのファイルに1行ずつ追記する", async () => {
    const log = createReportUsageLog(root())

    log.append(entry(at(9, 0), "claude-session-1"))
    log.append(entry(at(23, 30), "claude-session-2"))
    log.append(entry(at(1, 15, 23), "claude-session-3"))
    await log.flush()

    expect(readdirSync(root()).toSorted()).toEqual(["2026-09-22.jsonl", "2026-09-23.jsonl"])
    expect(readLines("2026-09-22.jsonl").length).toBe(2)
    expect(readLines("2026-09-23.jsonl").length).toBe(1)
  })

  it("1行の鍵は版・日時・セッションID・figure の種類と理由・節の札と許さない塊の数・塊の種類と欄・逃げ道の記法（外・容れ物の中・塊の無いもの）・知らない種類の数で、日時は ISO 8601（オフセット付き）", async () => {
    const log = createReportUsageLog(root())

    log.append(entry(at(9, 0)))
    await log.flush()

    const [record] = readLines("2026-09-22.jsonl")
    expect(keysOf(record)).toEqual([
      "v",
      "at",
      "sessionId",
      "driver",
      "figureKind",
      "noneReason",
      "sectionShapeTags",
      "sectionBlockKinds",
      "forbiddenShapeSectionCount",
      "forbiddenShapeBlocks",
      "blockKinds",
      "blockFields",
      "notations",
      "containedNotations",
      "escapeNotations",
      "componentNames",
      "parameterCount",
      "expressionPropCount",
      "markdownNotationKinds",
      "unknownBlockCount",
      "brokenFenceCount",
      "listStyles",
      "mermaidKinds",
      "hasModifiedFiles",
      "hasComparisonOrImage",
      "forTask",
      "hasFigure",
      "readImageWithoutImageBlock",
      "emphasisCount",
      "graphEdgeCount",
      "graphUnlabeledEdgeCount",
      "graphNodeCount",
      "hasUnverifiedCheck",
      "hasHowToVerify",
      "taskGenre",
      "taskOutcome",
      "pattern",
      "hasFavor",
      "hasSourceReference",
      "shortTable",
      "hasKeyFigures",
      "conclusionNumbersWithoutKeyFigures",
      "argumentChars",
      "inheritedFields",
      "reportSchema",
      "predicateCounts",
      "measuredWordSpellings",
    ])
    expect(record).toMatchObject({
      v: REPORT_USAGE_FORMAT_VERSION,
      sessionId: "claude-session-1",
      figureKind: "none",
      noneReason: "short-answer",
      driver: "sdk",
      sectionShapeTags: ["cause", "unspecified"],
      sectionBlockKinds: [["table"], ["text"]],
      forbiddenShapeSectionCount: 1,
      forbiddenShapeBlocks: [{ shapeTag: "cause", blockKind: "table", count: 1 }],
      listStyles: ["bullet"],
      mermaidKinds: [],
      blockKinds: ["text", "table"],
      blockFields: ["tableChange"],
      notations: ["list"],
      containedNotations: [],
      escapeNotations: [],
      componentNames: ["Table", "Markdown"],
      markdownNotationKinds: ["quote"],
      unknownBlockCount: 0,
      brokenFenceCount: 0,
      hasModifiedFiles: true,
      hasComparisonOrImage: false,
      forTask: true,
      hasFigure: true,
      readImageWithoutImageBlock: false,
      taskGenre: "decision",
      taskOutcome: "finished",
      pattern: "answer",
      hasFavor: false,
      hasSourceReference: true,
      shortTable: true,
      argumentChars: { total: 1200, fields: { conclusion: 40, sections: 900 } },
      inheritedFields: ["favor", "closing"],
      reportSchema: "a2ui",
    })
    // オフセットはそのマシンのローカル時刻で決まるので、頭だけを見る。
    expect(JSON.stringify(record)).toMatch(/"at":"2026-09-22T09:00:00[+-]\d{2}:\d{2}"/)
  })

  it("渡された件の欄は、図と節の札の欄を平らに広げたうえで、入れ子の中まで全部行に残る", async () => {
    const log = createReportUsageLog(root())
    const { figure, shapeTags, ...rest } = entry(at(9, 0))

    log.append(entry(at(9, 0)))
    await log.flush()

    const lines = readLines("2026-09-22.jsonl")
    expect(lines).toHaveLength(1)
    expectEveryFieldKept({ ...figure, ...shapeTags, ...rest }, lines[0])
  })

  it("差し戻しの件の欄は全部行に残る", async () => {
    const log = createReportUsageLog(root())
    const rejection = {
      mode: "reject",
      at: at(9, 5),
      sessionId: "claude-session-1",
      reasons: ["resend"],
      argumentChars: { total: 800, fields: { conclusion: 50 } },
      inheritedFields: ["sections"],
      toolErrorFields: [{ field: "sections.n.kind", code: "invalid_union" }],
      plainWordSpellings: ["再演"],
    } as const

    log.appendRejection(rejection)
    await log.flush()

    const lines = readLines("2026-09-22.jsonl")
    expect(lines).toHaveLength(1)
    // `mode` は行の `kind` に写る。
    expectEveryFieldKept(rejection, lines[0], ["mode"])
  })

  describe("差し戻しの次の呼び出し", () => {
    const rejection = (reasons: readonly string[], minute: number) =>
      ({
        mode: "reject",
        at: at(9, minute),
        sessionId: "claude-session-1",
        reasons,
        argumentChars: { total: 800, fields: {} },
        inheritedFields: [],
        toolErrorFields: [],
        plainWordSpellings: [],
      }) as const

    it("差し戻しのあとに受け付けた呼び出しが来ると、差し戻しの行に空の理由と次の字数が付く", async () => {
      const log = createReportUsageLog(root())

      log.appendRejection(rejection(["resend"], 5))
      log.append({ ...entry(at(9, 6)), argumentChars: { total: 300, fields: {} } })
      await log.flush()

      expect(readLines("2026-09-22.jsonl")).toMatchObject([
        { kind: "rejected", nextCall: { reasons: [], chars: 300 } },
        { sessionId: "claude-session-1" },
      ])
    })

    it("同じ理由で2回差し戻されると、1回目の行には2回目の理由が付き、2回目の行には次が付かない", async () => {
      const log = createReportUsageLog(root())

      log.appendRejection(rejection(["resend"], 5))
      log.appendRejection({
        ...rejection(["resend"], 6),
        argumentChars: { total: 500, fields: {} },
      })
      await log.flush()

      const [first, second] = readLines("2026-09-22.jsonl")
      expect(first).toMatchObject({ nextCall: { reasons: ["resend"], chars: 500 } })
      expect(second).not.toHaveProperty("nextCall")
    })

    it("別のセッションの呼び出しは、待っている差し戻しの次に数えない", async () => {
      const log = createReportUsageLog(root())

      log.appendRejection(rejection(["resend"], 5))
      log.append(entry(at(9, 6), "claude-session-2"))
      await log.flush()

      const lines = readLines("2026-09-22.jsonl")
      expect(lines).toHaveLength(2)
      expect(lines[1]).toMatchObject({ kind: "rejected" })
      expect(lines[1]).not.toHaveProperty("nextCall")
    })
  })

  it("数えるだけの条の件は、差し戻しの行と同じ形の counted の行になる", async () => {
    const log = createReportUsageLog(root())

    log.appendRejection({
      mode: "count",
      at: at(9, 5),
      sessionId: "claude-session-1",
      reasons: ["long-table"],
      argumentChars: { total: 800, fields: { conclusion: 50 } },
      inheritedFields: [],
      toolErrorFields: [],
      plainWordSpellings: [],
    })
    await log.flush()

    expect(readLines("2026-09-22.jsonl")).toMatchObject([
      { v: REPORT_USAGE_FORMAT_VERSION, kind: "counted", reasons: ["long-table"] },
    ])
  })

  it.each(["reject", "count"] as const)(
    "plain-word が理由の %s の行は、見つけた表の綴りだけを持ち、文面の欄を持たない",
    async (mode) => {
      const log = createReportUsageLog(root())

      log.appendRejection({
        mode,
        at: at(9, 5),
        sessionId: "claude-session-1",
        reasons: ["plain-word"],
        argumentChars: { total: 800, fields: { conclusion: 50 } },
        inheritedFields: [],
        toolErrorFields: [],
        plainWordSpellings: ["再演", "有界な自律"],
      })
      await log.flush()

      const [record] = readLines("2026-09-22.jsonl")
      expect(keysOf(record)).toEqual([
        "v",
        "kind",
        "at",
        "sessionId",
        "driver",
        "reasons",
        "argumentChars",
        "inheritedFields",
        "reportSchema",
        "plainWordSpellings",
      ])
      expect(record).toMatchObject({ plainWordSpellings: ["再演", "有界な自律"] })
      expect(reportRejectionRecordSchema.parse(record)).toMatchObject({
        plainWordSpellings: ["再演", "有界な自律"],
      })
    },
  )

  describe("語彙で差し戻した speak の行", () => {
    const speechRejection = (
      reason: SpeechWordingRejectionReason,
      plainWordSpellings: readonly string[],
    ) => ({ at: at(9, 5), sessionId: "claude-session-1", reason, plainWordSpellings }) as const

    it("鍵は版・種類・日時・セッションID・駆動・理由の名前・表の綴りだけで、セリフの文面の欄を持たない", async () => {
      const log = createReportUsageLog(root())

      log.appendSpeechRejection(speechRejection("plain-word", ["再演", "有界な自律"]))
      await log.flush()

      const [record] = readLines("2026-09-22.jsonl")
      expect(keysOf(record)).toEqual([
        "v",
        "kind",
        "at",
        "sessionId",
        "driver",
        "reason",
        "plainWordSpellings",
      ])
      expect(speechRejectionRecordSchema.parse(record)).toEqual({
        v: REPORT_USAGE_FORMAT_VERSION,
        kind: "speech-rejected",
        at: expect.stringMatching(/^2026-09-22T09:05:00[+-]\d{2}:\d{2}$/),
        sessionId: "claude-session-1",
        driver: "sdk",
        reason: "plain-word",
        plainWordSpellings: ["再演", "有界な自律"],
      })
    })

    it("綴りの無い理由の行は綴りの欄を持たない", async () => {
      const log = createReportUsageLog(root())

      log.appendSpeechRejection(speechRejection("foreign-kanji", []))
      await log.flush()

      const [record] = readLines("2026-09-22.jsonl")
      expect(keysOf(record)).not.toContain("plainWordSpellings")
      expect(record).toMatchObject({ kind: "speech-rejected", reason: "foreign-kanji" })
    })

    it("待っている report の差し戻しの次の呼び出しには数えない", async () => {
      const log = createReportUsageLog(root())

      log.appendRejection({
        mode: "reject",
        at: at(9, 4),
        sessionId: "claude-session-1",
        reasons: ["resend"],
        argumentChars: { total: 800, fields: {} },
        inheritedFields: [],
        toolErrorFields: [],
        plainWordSpellings: [],
      })
      log.appendSpeechRejection(speechRejection("plain-word", ["再演"]))
      log.append({ ...entry(at(9, 6)), argumentChars: { total: 300, fields: {} } })
      await log.flush()

      expect(readLines("2026-09-22.jsonl")).toMatchObject([
        { kind: "speech-rejected" },
        { kind: "rejected", nextCall: { reasons: [], chars: 300 } },
        { sessionId: "claude-session-1" },
      ])
    })
  })

  it("計測の段階の語を見つけて通した speak の行は、版・種類・日時・セッションID・駆動・項目名だけを持つ", async () => {
    const log = createReportUsageLog(root())

    log.appendSpeechCount({
      at: at(9, 5),
      sessionId: "claude-session-1",
      measuredWordSpellings: ["確かめる", "札"],
    })
    await log.flush()

    const [record] = readLines("2026-09-22.jsonl")
    expect(keysOf(record)).toEqual([
      "v",
      "kind",
      "at",
      "sessionId",
      "driver",
      "measuredWordSpellings",
    ])
    expect(speechCountRecordSchema.parse(record)).toEqual({
      v: REPORT_USAGE_FORMAT_VERSION,
      kind: "speech-counted",
      at: expect.stringMatching(/^2026-09-22T09:05:00[+-]\d{2}:\d{2}$/),
      sessionId: "claude-session-1",
      driver: "sdk",
      measuredWordSpellings: ["確かめる", "札"],
    })
  })

  it("関所の差し戻しの行は、版・種類・日時・セッションID・駆動・関所・理由の名前・呼び手・種類だけを持つ", async () => {
    const log = createReportUsageLog(root())

    log.appendGateRefusal({
      at: at(9, 5),
      sessionId: "claude-session-1",
      source: "work-plan",
      reason: "malformed",
      role: "main",
      mode: "reject",
    })
    await log.flush()

    const [record] = readLines("2026-09-22.jsonl")
    expect(keysOf(record)).toEqual([
      "v",
      "kind",
      "at",
      "sessionId",
      "driver",
      "source",
      "reason",
      "role",
      "mode",
    ])
    expect(gateRefusalRecordSchema.parse(record)).toEqual({
      v: REPORT_USAGE_FORMAT_VERSION,
      kind: "gate-refused",
      at: expect.stringMatching(/^2026-09-22T09:05:00[+-]\d{2}:\d{2}$/),
      sessionId: "claude-session-1",
      driver: "sdk",
      source: "work-plan",
      reason: "malformed",
      role: "main",
      mode: "reject",
    })
  })

  it("保持の日数が無いので、掃除しても古い日付のファイルは消えない", async () => {
    const log = createReportUsageLog(root())
    log.append(entry(at(9, 0)))
    await log.flush()

    log.pruneExpired("2030-01-01")

    expect(readdirSync(root())).toEqual(["2026-09-22.jsonl"])
  })

  it("figure に図を置いた行は figureKind だけを持ち、noneReason を持たない", async () => {
    const log = createReportUsageLog(root())

    log.append(entry(at(9, 0), "claude-session-1", { figureKind: "graph" }))
    await log.flush()

    const [record] = readLines("2026-09-22.jsonl")
    expect(record).toMatchObject({ figureKind: "graph" })
    expect(keysOf(record)).not.toContain("noneReason")
  })

  it.each([
    "optionCompare",
    "decisions",
    "shots",
    "samples",
    "causeChain",
    "haltPoint",
    "taskGraph",
    "reviewFindings",
  ] as const)(
    "主役の欄に図でない主役の部品を置いた行は、figureKind が %s のまま行の形の検査を通る",
    async (figureKind) => {
      const log = createReportUsageLog(root())

      log.append(entry(at(9, 0), "claude-session-1", { figureKind }))
      await log.flush()

      const [record] = readLines("2026-09-22.jsonl")
      expect(reportUsageRecordSchema.parse(record)).toMatchObject({ figureKind })
    },
  )

  it("差し戻しの行は同じ日付ファイルに入り、鍵は版・種類・日時・セッションID・差し戻しの名前・引数の字数・引き継いだ欄の名前・型の渡し方だけ", async () => {
    const log = createReportUsageLog(root())

    log.appendRejection({
      mode: "reject",
      at: at(9, 5),
      sessionId: "claude-session-1",
      reasons: ["resend", "long-paragraph"],
      argumentChars: { total: 800, fields: { conclusion: 50 } },
      inheritedFields: ["sections"],
      toolErrorFields: [],
      plainWordSpellings: [],
    })
    await log.flush()

    const [record] = readLines("2026-09-22.jsonl")
    expect(keysOf(record)).toEqual([
      "v",
      "kind",
      "at",
      "sessionId",
      "driver",
      "reasons",
      "argumentChars",
      "inheritedFields",
      "reportSchema",
    ])
    expect(record).toMatchObject({
      v: REPORT_USAGE_FORMAT_VERSION,
      kind: "rejected",
      sessionId: "claude-session-1",
      reasons: ["resend", "long-paragraph"],
      argumentChars: { total: 800, fields: { conclusion: 50 } },
      inheritedFields: ["sections"],
      reportSchema: "a2ui",
    })
  })

  it("形の検査で落ちた欄があれば、差し戻しの行に欄名と code だけを書く", async () => {
    const log = createReportUsageLog(root())

    log.appendRejection({
      mode: "reject",
      at: at(9, 5),
      sessionId: "claude-session-1",
      reasons: ["tool-error"],
      argumentChars: { total: 800, fields: {} },
      inheritedFields: [],
      toolErrorFields: [{ field: "sections.n.blocks.n.kind", code: "invalid_union" }],
      plainWordSpellings: [],
    })
    await log.flush()

    const [record] = readLines("2026-09-22.jsonl")
    expect(record).toMatchObject({
      toolErrorFields: [{ field: "sections.n.blocks.n.kind", code: "invalid_union" }],
    })
  })

  it.each(["json-schema", "short-type", "body-fence"])(
    "旧い型の渡し方（%s）で書かれた記録の行も読める",
    async (past) => {
      const log = createReportUsageLog(root())
      log.append(entry(at(9, 0)))
      await log.flush()
      const [line] = readLines("2026-09-22.jsonl")

      expect(
        reportUsageRecordSchema.safeParse({ ...z.looseObject({}).parse(line), reportSchema: past })
          .success,
      ).toBe(true)
    },
  )
})
