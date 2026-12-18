import { describe, expect, it } from "vitest"

import type {
  GateRefusalEntry,
  ReportFollowUpEntry,
  ReportRejectionEntry,
  ReportUsageEntry,
  SpeechCountEntry,
  SpeechRejectionEntry,
} from "../../../../src/server/report/core/usage/report-usage.ts"
import type { ReportSection } from "../../../../src/shared/report/report-block.ts"
import type { UserPlainWordSpelling } from "../../../../src/shared/report/user-plain-word-spelling.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { reportOfDrawn } from "../../../fixture/report-event.ts"
import { createStubDriver } from "../../../fixture/session-driver.ts"
import { requestEvent } from "../../../fixture/session-event.ts"
import { collector, launchWith, sessionInfo } from "../../../fixture/session-manager-record.ts"
import { createSessionManager, waitForBatch } from "../../../fixture/session-manager.ts"
import { checkedOptionalToolUseId, checkedToolUseId } from "../../../fixture/tool-use-id.ts"
import { checkedUserPlainWord } from "../../../fixture/user-plain-word.ts"

/** 差し戻した `report` の引数の字数（架空の値）。 */
const ARGUMENT_CHARS = { total: 120, fields: { conclusion: 30 } } as const

describe("createSessionManager", () => {
  // `report` の塊の使われ方の記録。描いた（差し戻されなかった）report だけが1行になることを
  // ここで固定する（docs/research/report-block.md「回し方（数えて足す・外す）」）。
  describe("report の塊の使われ方の記録", () => {
    /** 描いた `report` の `SessionEvent`（中身はすべて手で書いた架空のもの）。 */
    function reportWithSections(
      sections: readonly ReportSection[],
      droppedCount = 0,
    ): SessionEvent {
      return reportOfDrawn({
        toolUseId: "toolu_r1",
        conclusion: "架空の結論。",
        sections,
        droppedCount,
      })
    }

    function startReportUsageManagerWithStub(
      userPlainWords: () => readonly UserPlainWordSpelling[] = () => [],
    ) {
      const stub = createStubDriver()
      const { entries, append } = collector<ReportUsageEntry>()
      const rejected = collector<ReportRejectionEntry>()
      const followed = collector<ReportFollowUpEntry>()
      const speechRejected = collector<SpeechRejectionEntry>()
      const speechCounted = collector<SpeechCountEntry>()
      const gateRefused = collector<GateRefusalEntry>()
      const manager = createSessionManager({
        reportUsageLog: {
          append,
          appendRejection: rejected.append,
          appendFollowUp: followed.append,
          appendSpeechRejection: speechRejected.append,
          appendSpeechCount: speechCounted.append,
          appendGateRefusal: gateRefused.append,
        },
        userPlainWords,
        launchSession: launchWith(stub),
      })
      return {
        manager,
        stub,
        entries,
        rejections: rejected.entries,
        followUps: followed.entries,
        speechRejections: speechRejected.entries,
        speechCounts: speechCounted.entries,
        gateRefusals: gateRefused.entries,
      }
    }

    it("依頼が届くと、聞き直しか否かの真偽だけを時刻・セッションIDとともに渡す", async () => {
      const { stub, followUps } = startReportUsageManagerWithStub()
      await waitForBatch()

      stub.emit(sessionInfo("claude-session-1"))
      stub.emit(requestEvent("もう一度架空の話を"))
      await waitForBatch()

      expect(followUps).toEqual([
        { at: expect.any(Number), sessionId: "claude-session-1", restated: true },
      ])
    })

    it("描いた report のたびに、塊の種類と時刻・セッションIDを1行書く", async () => {
      const { stub, entries } = startReportUsageManagerWithStub()
      await waitForBatch()

      stub.emit(sessionInfo("claude-session-1"))
      stub.emit(
        reportWithSections([
          {
            heading: "",
            blocks: [{ kind: "text", text: "架空の根拠。", fold: "", aside: "" }],
          },
        ]),
      )
      await waitForBatch()

      expect(entries).toEqual([
        {
          at: 1_000,
          sessionId: "claude-session-1",
          figure: { figureKind: "none", noneReason: "unrecorded" },
          pattern: "none",
          shapeTags: {
            sectionShapeTags: ["unspecified"],
            sectionBlockKinds: [["text"]],
            forbiddenShapeSectionCount: 0,
            forbiddenShapeBlocks: [],
          },
          blockKinds: ["text"],
          blockFields: [],
          notations: [],
          containedNotations: [],
          escapeNotations: [],
          componentNames: ["Report", "Section", "Paragraph"],
          parameterCount: 0,
          expressionPropCount: 0,
          markdownNotationKinds: [],
          unknownBlockCount: 0,
          brokenFenceCount: 0,
          listStyles: [],
          mermaidKinds: [],
          hasModifiedFiles: false,
          hasComparisonOrImage: false,
          forTask: false,
          hasFigure: false,
          readImageWithoutImageBlock: false,
          emphasisCount: 0,
          graphEdgeCount: 0,
          graphUnlabeledEdgeCount: 0,
          graphNodeCount: 0,
          hasUnverifiedCheck: false,
          hasHowToVerify: false,
          taskGenre: "none",
          taskOutcome: "none",
          hasFavor: false,
          hasSourceReference: false,
          shortTable: false,
          hasKeyFigures: false,
          conclusionNumbersWithoutKeyFigures: false,
          argumentChars: { total: 0, fields: {} },
          inheritedFields: [],
          predicateCounts: { wagoVerbCount: 0, sahenCount: 0 },
          measuredWordSpellings: [],
          sessionSummary: undefined,
        },
      ])
    })

    describe("画像を読んだのに image が無い回", () => {
      const textOnly = (): SessionEvent =>
        reportWithSections([
          {
            heading: "",
            blocks: [{ kind: "text", text: "架空の根拠。", fold: "", aside: "" }],
          },
        ])
      const readStarted = (parentToolUseId?: string): SessionEvent => ({
        kind: "tool-started",
        toolUseId: checkedToolUseId("toolu_read"),
        name: "Read",
        input: { file_path: "/tmp/fictional.png" },
        parentToolUseId: checkedOptionalToolUseId(parentToolUseId),
      })

      it("メインが画像を Read したターンの report は真で、turn-finished のあとのターンは偽に戻る", async () => {
        const { stub, entries } = startReportUsageManagerWithStub()
        await waitForBatch()

        stub.emit(sessionInfo("claude-session-1"))
        stub.emit(readStarted(undefined))
        stub.emit(textOnly())
        stub.emit({ kind: "turn-finished", outcome: { kind: "completed" } })
        stub.emit(textOnly())
        await waitForBatch()

        expect(entries.map((entry) => entry.readImageWithoutImageBlock)).toEqual([true, false])
      })

      it("サブエージェントの Read は数えない", async () => {
        const { stub, entries } = startReportUsageManagerWithStub()
        await waitForBatch()

        stub.emit(sessionInfo("claude-session-1"))
        stub.emit(readStarted("toolu_parent"))
        stub.emit(textOnly())
        await waitForBatch()

        expect(entries.map((entry) => entry.readImageWithoutImageBlock)).toEqual([false])
      })
    })

    it("claude 側のセッションIDが分からないうちは書かない", async () => {
      const { stub, entries, rejections, speechRejections } = startReportUsageManagerWithStub()
      await waitForBatch()

      stub.emit(reportWithSections([]))
      stub.emit({
        kind: "report-rejected",
        reasons: ["resend"],
        argumentChars: ARGUMENT_CHARS,
        inheritedFields: [],
        toolErrorFields: [],
        plainWordSpellings: [],
      })
      stub.emit({ kind: "speech-rejected", reason: "foreign-kanji", plainWordSpellings: [] })
      await waitForBatch()

      expect(entries).toEqual([])
      expect(rejections).toEqual([])
      expect(speechRejections).toEqual([])
    })

    it("語彙で差し戻した speak は、理由の名前と表の綴りと時刻・セッションIDだけを書き、report の口には渡さない", async () => {
      const { stub, entries, rejections, speechRejections } = startReportUsageManagerWithStub()
      await waitForBatch()

      stub.emit(sessionInfo("claude-session-1"))
      stub.emit({ kind: "speech-rejected", reason: "plain-word", plainWordSpellings: ["再演"] })
      stub.emit({ kind: "speech-rejected", reason: "foreign-kanji", plainWordSpellings: [] })
      await waitForBatch()

      expect(speechRejections).toEqual([
        {
          at: 1_000,
          sessionId: "claude-session-1",
          reason: "plain-word",
          plainWordSpellings: ["再演"],
        },
        {
          at: 1_000,
          sessionId: "claude-session-1",
          reason: "foreign-kanji",
          plainWordSpellings: [],
        },
      ])
      expect(entries).toEqual([])
      expect(rejections).toEqual([])
    })

    it("利用者が登録した語を含む report は、記録の計測の段階の項目に綴りだけを入れる", async () => {
      const { stub, entries } = startReportUsageManagerWithStub(() => [
        checkedUserPlainWord("架空語彙"),
      ])
      await waitForBatch()

      stub.emit(sessionInfo("claude-session-1"))
      stub.emit(
        reportWithSections([
          {
            heading: "",
            blocks: [{ kind: "text", text: "独自の文面の架空語彙。", fold: "", aside: "" }],
          },
        ]),
      )
      await waitForBatch()

      expect(entries.map((entry) => entry.measuredWordSpellings)).toEqual([["架空語彙"]])
      expect(JSON.stringify(entries)).not.toContain("独自の文面")
    })

    it("計測の段階の語を見つけて通した speak は、項目名と時刻・セッションIDだけを書き、差し戻しの口には渡さない", async () => {
      const { stub, entries, speechRejections, speechCounts } = startReportUsageManagerWithStub()
      await waitForBatch()

      stub.emit({ kind: "speech-counted", measuredWordSpellings: ["札"] })
      stub.emit(sessionInfo("claude-session-1"))
      stub.emit({ kind: "speech-counted", measuredWordSpellings: ["確かめる", "札"] })
      await waitForBatch()

      expect(speechCounts).toEqual([
        { at: 1_000, sessionId: "claude-session-1", measuredWordSpellings: ["確かめる", "札"] },
      ])
      expect(speechRejections).toEqual([])
      expect(entries).toEqual([])
    })

    it("関所の差し戻しは、関所・理由の名前・呼び手・種類と時刻・セッションIDだけを書く", async () => {
      const { stub, gateRefusals, entries } = startReportUsageManagerWithStub()
      await waitForBatch()

      stub.emit({
        kind: "gate-refused",
        source: "stop",
        reason: "implementer-stop-unreported",
        role: "delegate",
        mode: "reject",
      })
      stub.emit(sessionInfo("claude-session-1"))
      stub.emit({
        kind: "gate-refused",
        source: "report",
        reason: "resend",
        role: "main",
        mode: "pass-by-cap",
      })
      await waitForBatch()

      expect(gateRefusals).toEqual([
        {
          at: 1_000,
          sessionId: "claude-session-1",
          source: "report",
          reason: "resend",
          role: "main",
          mode: "pass-by-cap",
        },
      ])
      expect(entries).toEqual([])
    })

    it("差し戻した report は、種類の名前と表の綴りと時刻・セッションIDだけを差し戻しの行として書く", async () => {
      const { stub, entries, rejections } = startReportUsageManagerWithStub()
      await waitForBatch()

      stub.emit(sessionInfo("claude-session-1"))
      stub.emit({
        kind: "report-rejected",
        reasons: ["resend", "plain-word"],
        argumentChars: ARGUMENT_CHARS,
        inheritedFields: ["favor"],
        toolErrorFields: [],
        plainWordSpellings: ["再演"],
      })
      await waitForBatch()

      expect(rejections).toEqual([
        {
          mode: "reject",
          at: 1_000,
          sessionId: "claude-session-1",
          reasons: ["resend", "plain-word"],
          argumentChars: ARGUMENT_CHARS,
          inheritedFields: ["favor"],
          toolErrorFields: [],
          plainWordSpellings: ["再演"],
        },
      ])
      expect(entries).toEqual([])
    })

    it("数えるだけの条に当たった report は、同じ口に count の件として書く", async () => {
      const { stub, entries, rejections } = startReportUsageManagerWithStub()
      await waitForBatch()

      stub.emit(sessionInfo("claude-session-1"))
      stub.emit({
        kind: "report-counted",
        reasons: ["long-table", "plain-word"],
        argumentChars: ARGUMENT_CHARS,
        inheritedFields: [],
        plainWordSpellings: ["再演"],
      })
      await waitForBatch()

      expect(rejections).toEqual([
        {
          mode: "count",
          at: 1_000,
          sessionId: "claude-session-1",
          reasons: ["long-table", "plain-word"],
          argumentChars: ARGUMENT_CHARS,
          inheritedFields: [],
          toolErrorFields: [],
          plainWordSpellings: ["再演"],
        },
      ])
      expect(entries).toEqual([])
    })
  })
})
