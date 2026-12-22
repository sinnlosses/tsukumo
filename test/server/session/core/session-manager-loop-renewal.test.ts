import { describe, expect, it } from "vitest"

import type { ChatArchiveEntry } from "../../../../src/server/chat/core/archive/chat-archive-port.ts"
import type { ReportFollowUpEntry } from "../../../../src/server/report/core/usage/report-usage.ts"
import { promptOpeningEvent } from "../../../../src/server/session-driver/core/prompt-opening-event.ts"
import type { SessionDriver } from "../../../../src/server/session-driver/core/session-driver.ts"
import type { ExperienceMetricEntry } from "../../../../src/server/usage/core/experience/experience-metric.ts"
import type { DiagnosticEntry } from "../../../../src/shared/diagnostic/diagnostic-record.ts"
import type { ServerFrame } from "../../../../src/shared/frame.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { NOOP_CHAT_ARCHIVE } from "../../../fixture/chat.ts"
import {
  FINISHED_LOOP_TURN,
  LOOP_REQUEST,
  scheduledWakeups,
  TURN_COMPLETED,
} from "../../../fixture/loop-turn.ts"
import { createStubDriver } from "../../../fixture/session-driver.ts"
import { CHARACTER_EVENT, sessionInfoEvent } from "../../../fixture/session-event.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { collector, launchWith } from "../../../fixture/session-manager-record.ts"
import { createSessionManager, waitForBatch } from "../../../fixture/session-manager.ts"

/** `/clear` を受けた駆動が、会話を捨てて流すイベント。 */
const CLEARED_CONVERSATION: readonly SessionEvent[] = [
  { kind: "conversation-cleared" },
  sessionInfoEvent({ sessionId: checkedSessionId("s-2") }),
  TURN_COMPLETED,
]

function startLoopManager() {
  const stub = createStubDriver()
  // 本物の駆動と同じく、言葉を送った呼び出しの中でターンの始まりのイベントを流す。
  const driver: SessionDriver = {
    ...stub.driver,
    prompt: (prompt, opening) => {
      stub.driver.prompt(prompt, opening)
      stub.emit(promptOpeningEvent(opening, prompt))
    },
    promptWithoutRecord: (text) => {
      stub.driver.promptWithoutRecord(text)
      stub.emit({ kind: "turn-started" })
    },
  }
  const diagnostic = collector<DiagnosticEntry>()
  const archive = collector<ChatArchiveEntry>()
  const followUp = collector<ReportFollowUpEntry>()
  const metric = collector<ExperienceMetricEntry>()
  const manager = createSessionManager({
    diagnosticLog: {
      append: (entries) => entries.forEach(diagnostic.append),
      readRange: () => [],
    },
    chatArchive: {
      ...NOOP_CHAT_ARCHIVE,
      append: (_packName, entry) => {
        archive.append(entry)
      },
    },
    reportUsageLog: {
      append: () => {},
      appendRejection: () => {},
      appendFollowUp: followUp.append,
      appendSpeechRejection: () => {},
      appendSpeechCount: () => {},
      appendGateRefusal: () => {},
    },
    experienceMetricLog: { append: metric.append, readRange: () => [] },
    launchSession: launchWith(stub, driver),
  })
  const frames: ServerFrame[] = []
  manager.subscribe((frame) => frames.push(frame))
  return {
    stub,
    sent: () => stub.calls.filter((call) => call.startsWith("prompt")),
    delivered: () =>
      frames.flatMap((frame) =>
        frame.type === "events" ? frame.events.map(({ event }) => event) : [],
      ),
    diagnostic: diagnostic.entries,
    archivedRequests: () => archive.entries.filter(({ kind }) => kind === "request"),
    followUps: followUp.entries,
    readings: () => metric.entries.filter(({ kind }) => kind === "reading"),
  }
}

describe("createSessionManager", () => {
  describe("会話の更新", () => {
    it("1件を終えると、会話を消して一覧を知らせてから、同じ依頼文を1回だけ送り直す", async () => {
      const { stub, sent, delivered } = startLoopManager()
      await waitForBatch()

      FINISHED_LOOP_TURN.forEach(stub.emit)
      CLEARED_CONVERSATION.forEach(stub.emit)
      await waitForBatch()

      expect(sent()).toEqual([
        "promptWithoutRecord:/clear",
        `prompt:resent-request:${LOOP_REQUEST}`,
      ])
      const events = delivered()
      const afterClear = events.slice(events.findIndex(({ kind }) => kind === "turn-started"))
      expect(afterClear).toEqual([
        { kind: "turn-started" },
        { kind: "conversation-cleared" },
        {
          kind: "conversation-renewed",
          past: [
            {
              sessionId: "s-1",
              task: { id: "bd-a1", name: "架空のタスク" },
              favor: "架空の用件",
            },
          ],
        },
        sessionInfoEvent({ sessionId: checkedSessionId("s-2") }),
        TURN_COMPLETED,
        { kind: "request", text: LOOP_REQUEST, images: [], documents: [], resent: true },
      ])
    })

    it("送り直した依頼は、会話のアーカイブ・聞き直しの記録・読む時間のどれにも数えない", async () => {
      const { stub, archivedRequests, followUps, readings } = startLoopManager()
      await waitForBatch()

      stub.emit(CHARACTER_EVENT)
      FINISHED_LOOP_TURN.forEach(stub.emit)
      CLEARED_CONVERSATION.forEach(stub.emit)
      await waitForBatch()

      expect(archivedRequests()).toHaveLength(1)
      expect(followUps).toHaveLength(1)
      expect(readings()).toEqual([])
    })

    it("更新しなかったターンは、理由の語だけを診断の記録に残す（依頼文は残さない）", async () => {
      const { stub, sent, diagnostic } = startLoopManager()
      await waitForBatch()

      const unscheduled = [...FINISHED_LOOP_TURN.slice(0, -1), scheduledWakeups(0), TURN_COMPLETED]
      unscheduled.forEach(stub.emit)
      await waitForBatch()

      expect(sent()).toEqual([])
      expect(diagnostic.filter(({ flow }) => flow === "loop-renewal-skipped")).toEqual([
        { flow: "loop-renewal-skipped", at: 1_000, reason: "no-self-wakeup" },
      ])
      expect(JSON.stringify(diagnostic)).not.toContain(LOOP_REQUEST)
    })
  })
})
