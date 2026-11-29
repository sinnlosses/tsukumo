import { describe, expect, it } from "vitest"

import {
  createExperienceMetricRecorder,
  type ExperienceMetricEntry,
} from "../../../../../src/server/usage/core/experience/experience-metric.ts"
import type { ReportSection } from "../../../../../src/shared/report/report-block.ts"
import type { PendingAsk } from "../../../../../src/shared/session-driver/pending-ask.ts"
import type { SessionEvent } from "../../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../src/shared/session/session-state.ts"
import { parseWorkPlan } from "../../../../../src/shared/session/work-plan.ts"
import { reportOfDrawn } from "../../../../fixture/report-event.ts"
import { requestEvent } from "../../../../fixture/session-event.ts"
import { checkedSessionId } from "../../../../fixture/session-id.ts"

/** 依頼の文面に入れる目印。記録の行に出てはいけない。 */
const REQUEST_MARK = "架空の依頼の目印・青い傘"

const SESSION_INFO: SessionEvent = {
  kind: "session-info",
  sessionId: checkedSessionId("claude-session-1"),
  model: undefined,
  permissionMode: undefined,
  slashCommands: [],
  terminalSlashCommands: [],
  skillNames: [],
  agentNames: [],
}

const REQUEST = requestEvent(REQUEST_MARK)
const COMPLETED: SessionEvent = {
  kind: "turn-finished",
  outcome: { kind: "completed" },
}
const FAILED: SessionEvent = {
  kind: "turn-finished",
  outcome: { kind: "failed", cause: { kind: "api-error" } },
}

function permission(id: string): PendingAsk {
  return {
    kind: "permission",
    id,
    toolName: "Bash",
    input: { command: REQUEST_MARK },
  }
}

function pending(...asks: readonly PendingAsk[]): SessionEvent {
  return { kind: "pending-changed", pending: asks }
}

/**
 * `receive` と同じ順（畳んでから係に見せる）でイベントを流す。
 * 時刻は秒で渡し、ミリ秒に直す。
 */
function createHarness() {
  const entries: ExperienceMetricEntry[] = []
  const recorder = createExperienceMetricRecorder({
    append: (entry) => {
      entries.push(entry)
    },
    readRange: () => [],
  })
  let state: SessionState = INITIAL_SESSION_STATE
  const send = (second: number, event: SessionEvent): void => {
    const at = second * 1000
    state = applySessionEvent(state, event, at)
    recorder.observe(event, state, at)
  }
  const restart = (): void => {
    recorder.noteRestart()
    state = INITIAL_SESSION_STATE
  }
  send(0, SESSION_INFO)
  return { entries, send, restart }
}

describe("createExperienceMetricRecorder", () => {
  it("依頼を送ってから閉じるまでを、閉じた局面と一緒に1行書く", () => {
    const { entries, send } = createHarness()

    send(10, REQUEST)
    send(40, COMPLETED)

    expect(entries).toEqual([
      {
        at: 40_000,
        sessionId: "claude-session-1",
        kind: "conclusion",
        moment: "deliver",
        untilConclusionMs: 30_000,
        askingMs: 0,
        askCount: 0,
        delegated: false,
        phaseCount: 0,
        planStopped: false,
      },
    ])
  })

  describe("ワークプランの見積もり", () => {
    const planCall = (input: object): SessionEvent => {
      const plan = parseWorkPlan({
        phases: ["架空の調べ", "架空の実装"],
        current: 0,
        ...input,
      })
      if (plan === undefined) {
        throw new Error("fixture plan must parse")
      }
      return { kind: "work-plan", ...plan }
    }

    it("最初に受け取った見積もりを残し、出し直しでは差し替えない", () => {
      const { entries, send } = createHarness()

      send(10, REQUEST)
      send(12, planCall({ estimate: { minMinutes: 5, maxMinutes: 10 } }))
      send(
        20,
        planCall({
          current: 1,
          phaseSummary: "架空のまとめ",
          estimate: { minMinutes: 20, maxMinutes: 30 },
        }),
      )
      send(40, COMPLETED)

      expect(entries).toMatchObject([
        {
          estimate: { minMinutes: 5, maxMinutes: 10 },
          delegated: false,
          phaseCount: 2,
          planStopped: false,
        },
      ])
    })

    it("あとの呼び出しで初めて渡した見積もりも、最初のものとして残す", () => {
      const { entries, send } = createHarness()

      send(10, REQUEST)
      send(12, planCall({}))
      send(
        20,
        planCall({
          current: 1,
          phaseSummary: "架空のまとめ",
          estimate: { minMinutes: 3, maxMinutes: 6 },
        }),
      )
      send(40, COMPLETED)

      expect(entries).toMatchObject([{ estimate: { minMinutes: 3, maxMinutes: 6 } }])
    })

    it("委譲先の範囲を持つワークプランがあれば delegated が真になる", () => {
      const { entries, send } = createHarness()

      send(10, REQUEST)
      send(12, planCall({ delegatedRange: {} }))
      send(40, COMPLETED)

      expect(entries).toMatchObject([{ delegated: true, phaseCount: 2 }])
    })

    it("フェーズの閉じ方が stopped の report で planStopped が真になる", () => {
      const { entries, send } = createHarness()

      send(10, REQUEST)
      send(12, planCall({}))
      send(30, reportOfDrawn({ workPlanClosing: "stopped" }))
      send(40, COMPLETED)

      expect(entries).toMatchObject([{ planStopped: true }])
    })

    it("ワークプランの無い依頼と、前の依頼の見積もりは持ち越さない", () => {
      const { entries, send } = createHarness()

      send(10, REQUEST)
      send(12, planCall({ estimate: { minMinutes: 5, maxMinutes: 10 } }))
      send(20, COMPLETED)
      send(30, REQUEST)
      send(40, COMPLETED)

      expect(entries.findLast((entry) => entry.kind === "conclusion")).toEqual({
        at: 40_000,
        sessionId: "claude-session-1",
        kind: "conclusion",
        moment: "deliver",
        untilConclusionMs: 10_000,
        askingMs: 0,
        askCount: 0,
        delegated: false,
        phaseCount: 0,
        planStopped: false,
      })
    })
  })

  it("失敗で閉じたときは局面が stumble になる", () => {
    const { entries, send } = createHarness()

    send(10, REQUEST)
    send(25, FAILED)

    expect(entries).toMatchObject([{ moment: "stumble", untilConclusionMs: 15_000 }])
  })

  it("答え待ちの時間を足し、重なったお伺いは1回と数える", () => {
    const { entries, send } = createHarness()

    send(10, REQUEST)
    send(20, pending(permission("p1")))
    send(25, pending(permission("p1"), permission("p2")))
    send(30, pending(permission("p2")))
    send(35, pending())
    send(50, pending(permission("p3")))
    send(52, pending())
    send(60, COMPLETED)

    expect(entries).toMatchObject([{ askingMs: 17_000, askCount: 2, untilConclusionMs: 50_000 }])
  })

  it("閉じたあとの続きのターンでは2行目を書かない", () => {
    const { entries, send } = createHarness()

    send(10, REQUEST)
    send(20, COMPLETED)
    send(30, { kind: "turn-resumed" })
    send(40, COMPLETED)

    expect(entries.length).toBe(1)
  })

  it("つまずいてから deliver で閉じるまでの、送った回数と時間を書く", () => {
    const { entries, send } = createHarness()

    send(10, REQUEST)
    send(20, FAILED)
    send(30, REQUEST)
    send(40, FAILED)
    send(50, REQUEST)
    send(80, COMPLETED)

    expect(entries.filter((entry) => entry.kind === "recovery")).toEqual([
      {
        at: 80_000,
        sessionId: "claude-session-1",
        kind: "recovery",
        hands: 2,
        untilRecoveryMs: 60_000,
      },
    ])
  })

  it("起こし直しも1手と数え、開いていた依頼は書かずに捨てる", () => {
    const { entries, send, restart } = createHarness()

    send(10, REQUEST)
    send(20, { kind: "session-ended", reason: "架空の理由" })
    send(30, REQUEST)
    restart()
    send(40, SESSION_INFO)
    send(50, REQUEST)
    send(70, COMPLETED)

    expect(entries.filter((entry) => entry.kind === "conclusion").length).toBe(2)
    expect(entries.filter((entry) => entry.kind === "recovery")).toMatchObject([
      { hands: 3, untilRecoveryMs: 50_000 },
    ])
  })

  it("雑談モードでは書かない", () => {
    const { entries, send } = createHarness()

    send(5, { kind: "chat-mode-changed", chat: true })
    send(10, REQUEST)
    send(20, COMPLETED)

    expect(entries).toEqual([])
  })

  it("依頼の文面もお伺いの中身も、書いた行に入らない", () => {
    const { entries, send } = createHarness()

    send(10, REQUEST)
    send(15, pending(permission("p1")))
    send(18, pending())
    send(20, FAILED)
    send(30, REQUEST)
    send(40, COMPLETED)

    expect(entries.length).toBe(3)
    expect(JSON.stringify(entries)).not.toContain(REQUEST_MARK)
  })

  describe("読む時間", () => {
    const BODY_MARK = "架空の本文の目印・赤い靴"
    const sectionsWithTable: readonly ReportSection[] = [
      {
        heading: "",
        blocks: [
          { kind: "text", text: BODY_MARK, fold: "", aside: "" },
          {
            kind: "table",
            title: "架空の表",
            columns: ["列A", "列B"],
            rows: [["a", "b"]],
            rest: "",
            fold: "",
            aside: "",
          },
        ],
      },
    ]

    it("最終レポートで閉じてから次の依頼までの秒数と、字数・表率・図の有無を書く", () => {
      const { entries, send } = createHarness()

      send(10, REQUEST)
      send(20, reportOfDrawn({ sections: sectionsWithTable }))
      send(30, COMPLETED)
      send(75, REQUEST)

      const reading = entries.filter((entry) => entry.kind === "reading")
      expect(reading).toEqual([
        {
          at: 75_000,
          sessionId: "claude-session-1",
          kind: "reading",
          readingSeconds: 45,
          bodyChars: expect.any(Number),
          tableRate: 0.5,
          hasDiagram: false,
        },
      ])
      expect(reading[0]?.bodyChars).toBeGreaterThan(BODY_MARK.length)
    })

    it.each([
      [
        "figure の図",
        {
          figure: {
            kind: "mermaid",
            title: "",
            source: "x",
            fold: "",
            aside: "",
          },
        },
      ],
      [
        "セクションの中の図の部品",
        {
          sections: [
            {
              heading: "",
              blocks: [
                {
                  kind: "mermaid",
                  title: "",
                  source: "x",
                  fold: "",
                  aside: "",
                },
              ],
            },
          ],
        },
      ],
    ] as const)("%s があれば hasDiagram になり、本文は行に入らない", (_name, overrides) => {
      const { entries, send } = createHarness()

      send(10, REQUEST)
      send(20, reportOfDrawn({ sections: sectionsWithTable, ...overrides }))
      send(30, COMPLETED)
      send(40, REQUEST)

      expect(entries.filter((entry) => entry.kind === "reading")).toMatchObject([
        { hasDiagram: true },
      ])
      expect(JSON.stringify(entries)).not.toContain(BODY_MARK)
    })

    it("つまずいて閉じたときと、依頼が続いたあとの次の依頼では書かない", () => {
      const { entries, send } = createHarness()

      send(10, REQUEST)
      send(20, FAILED)
      send(30, REQUEST)
      send(40, COMPLETED)
      send(50, REQUEST)
      send(60, REQUEST)

      expect(entries.filter((entry) => entry.kind === "reading").length).toBe(1)
    })
  })
})
