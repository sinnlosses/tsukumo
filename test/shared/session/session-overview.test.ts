import { describe, expect, it } from "vitest"

import type { PendingAsk } from "../../../src/shared/session-driver/pending-ask.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import {
  foldSessionOverviews,
  parseSessionOverviewChange,
  sessionOverviewOf,
} from "../../../src/shared/session/session-overview.ts"
import { characterChangedEvent } from "../../fixture/character.ts"
import { option, question } from "../../fixture/inquiry-pending.ts"
import { reportEvent } from "../../fixture/report-event.ts"
import { requestEvent } from "../../fixture/session-event.ts"
import { checkedSessionSlot } from "../../fixture/session-slot.ts"
import { checkedToolUseId } from "../../fixture/tool-use-id.ts"
import { plan, stateAfter } from "../../fixture/work-strip-event.ts"

const CWD = "/架空の作業ツリー"

function overviewAfter(events: readonly SessionEvent[]) {
  return sessionOverviewOf(
    { slot: checkedSessionSlot(1), cwd: CWD, state: stateAfter(events) },
    60_000,
  )
}

function permissionAsk(input: Readonly<Record<string, unknown>>): PendingAsk {
  return { kind: "permission", id: "ask-permission", toolName: "Write", input }
}

const DENIED = {
  kind: "permission-denied",
  denial: { toolUseId: "denied-1", toolName: "Bash", reason: "架空の理由" },
} as const satisfies SessionEvent

describe("foldSessionOverviews", () => {
  const overviewAt = (slot: number, cwd: string) =>
    sessionOverviewOf({ slot: checkedSessionSlot(slot), cwd, state: stateAfter([]) }, 0)

  it("全件の置き換え・1件の差し替え・外れを、並びを保って畳む", () => {
    const all = foldSessionOverviews([overviewAt(9, "/前の並び")], {
      kind: "all",
      overviews: [overviewAt(2, "/二"), overviewAt(1, "/一")],
      restorations: [],
    })
    const changed = foldSessionOverviews(all, {
      kind: "changed",
      overview: overviewAt(2, "/二の新しい姿"),
    })
    const removed = foldSessionOverviews(changed, {
      kind: "removed",
      slot: checkedSessionSlot(1),
    })

    expect(changed.map(({ slot, cwd }) => [slot, cwd])).toEqual([
      [2, "/二の新しい姿"],
      [1, "/一"],
    ])
    expect(removed.map(({ slot }) => slot)).toEqual([2])
  })
})

describe("parseSessionOverviewChange", () => {
  it("読めない封筒は undefined にする", () => {
    expect(parseSessionOverviewChange({ kind: "removed", slot: 1 })).toEqual({
      kind: "removed",
      slot: 1,
    })
    for (const value of [
      undefined,
      { kind: "架空の種類" },
      { kind: "removed", slot: 0 },
      { kind: "all", overviews: [{ slot: "1" }], restorations: [] },
      { kind: "all", overviews: [], restorations: [{ slot: "1" }] },
    ]) {
      expect(parseSessionOverviewChange(value)).toBeUndefined()
    }
  })
})

describe("sessionOverviewOf", () => {
  it("迎える場面では、番号・作業ツリーのほかは無いことだけを持つ", () => {
    expect(overviewAfter([])).toEqual({
      slot: 1,
      status: "none",
      progress: { kind: "none" },
      inquiries: [],
      lanes: [],
      cwd: CWD,
      claude: "running",
    })
  })

  it("claude の子の様子は、休止で休止・起きたら動作に変わり、終わったあとは休止していても終了", () => {
    const dormant = { kind: "driver-dormancy-changed", dormant: true } as const
    const awakened = { kind: "driver-dormancy-changed", dormant: false } as const
    const ended = { kind: "session-ended", reason: "架空の終わり" } as const

    expect(overviewAfter([dormant]).claude).toBe("dormant")
    expect(overviewAfter([dormant, awakened]).claude).toBe("running")
    expect(overviewAfter([dormant, ended]).claude).toBe("ended")
  })

  it("働いているあいだは、帯の見出し・位置・区間の状態と、経過の起点の時刻を持つ", () => {
    const overview = overviewAfter([
      characterChangedEvent({ name: "架空の精霊", face: "/character/a/f.png", accent: "#123456" }),
      requestEvent(),
      plan(1),
      { kind: "speech", text: "架空のセリフ", expression: "default" },
    ])

    expect(overview).toEqual({
      slot: 1,
      status: "working",
      progress: {
        kind: "shown",
        heading: "架空のフェーズB",
        position: { kind: "shown", text: "2/3" },
        segments: ["done", "current", "upcoming"],
        elapsed: { word: "経過", origin: { kind: "counting", startedAt: 1 } },
      },
      latestSpeech: "架空のセリフ",
      inquiries: [],
      lanes: [],
      character: { name: "架空の精霊", face: "/character/a/f.png", accent: "#123456" },
      cwd: CWD,
      claude: "running",
    })
  })

  const COMPLETED = {
    kind: "turn-finished",
    outcome: { kind: "completed" },
  } as const satisfies SessionEvent
  const reported = (outcome: "finished" | "stopped"): SessionEvent =>
    reportEvent({
      task: { kind: "task", id: "T-架空", name: "架空のタスク", outcome, genre: "unspecified" },
    })
  const STOPPED_AT_B = {
    heading: "架空のフェーズB",
    position: { kind: "shown", text: "2/3" },
    segments: ["done", "current", "upcoming"],
  } as const
  const FINISHED = {
    heading: "",
    position: { kind: "none" },
    segments: ["done", "done", "done"],
  } as const

  it.each([
    [
      "答え待ち",
      [requestEvent(), plan(1), { kind: "pending-changed", pending: [permissionAsk({})] }],
      "awaiting-answer",
      { ...STOPPED_AT_B, segments: ["done", "asking", "upcoming"] },
    ],
    [
      "失敗",
      [
        requestEvent(),
        plan(1),
        { kind: "turn-finished", outcome: { kind: "failed", cause: { kind: "max-turns" } } },
      ],
      "failed",
      STOPPED_AT_B,
    ],
    ["停止", [requestEvent(), plan(1), reported("stopped"), COMPLETED], "stopped", STOPPED_AT_B],
    ["完了", [requestEvent(), plan(1), reported("finished"), COMPLETED], "done", FINISHED],
    [
      "完了のあとに自動判定の拒否だけが残る答え待ち",
      [requestEvent(), plan(1), DENIED, reported("finished"), COMPLETED],
      "awaiting-answer",
      FINISHED,
    ],
    [
      "ワークプランの無い作業中",
      [requestEvent()],
      "working",
      { heading: "", position: { kind: "none" }, segments: ["current"] },
    ],
  ] as const satisfies readonly (readonly [string, readonly SessionEvent[], string, object])[])(
    "%sの進みは、固定の文でなくフェーズの名前と実際の位置を持つ",
    (_name, events, status, progress) => {
      expect(overviewAfter(events)).toMatchObject({ status, progress })
    },
  )

  it("雑談中は進みを出さず、差し色は雑談の色にする", () => {
    const overview = overviewAfter([
      characterChangedEvent({ accent: "#123456", chatAccent: "#abcdef" }),
      { kind: "chat-mode-changed", chat: true },
      requestEvent(),
    ])

    expect(overview.progress).toEqual({ kind: "none" })
    expect(overview.character?.accent).toBe("#abcdef")
  })

  it("答え待ちの列は、答え待ち・自動判定の拒否の順に、答えるのに要る要約だけを持つ", () => {
    const overview = overviewAfter([
      requestEvent(),
      DENIED,
      {
        kind: "pending-changed",
        pending: [
          permissionAsk({ file_path: `${CWD}/src/架空.ts`, content: "架空の中身" }),
          {
            kind: "question",
            id: "ask-question",
            questions: [
              question({ multiSelect: true, options: [option("A案"), option("B案")] }),
              question({ header: "戻せない問い", text: "架空の質問2" }),
            ],
            briefs: [
              {
                header: "戻せない問い",
                whyAsk: "架空の理由",
                facts: [],
                options: [
                  { label: "A案", irreversible: false, figures: [] },
                  { label: "B案", irreversible: true, figures: [] },
                ],
              },
            ],
            imageSizes: [],
            unshelvedImages: [],
          },
        ],
      },
    ])

    expect(overview.status).toBe("awaiting-answer")
    expect(overview.inquiries).toEqual([
      {
        kind: "permission",
        id: "ask-permission",
        askedAt: 2,
        toolName: "Write",
        target: "src/架空.ts",
      },
      {
        kind: "question",
        id: "ask-question",
        askedAt: 2,
        questions: [
          {
            text: "架空の質問",
            multiSelect: true,
            optionLabels: ["A案", "B案"],
            hasIrreversibleOption: false,
          },
          {
            text: "架空の質問2",
            multiSelect: false,
            optionLabels: ["A案", "B案"],
            hasIrreversibleOption: true,
          },
        ],
      },
      { kind: "denial", id: "denied-1", askedAt: 1, toolName: "Bash", reason: "架空の理由" },
    ])
  })

  it("自動判定の拒否だけがあるときも、状態の語と答え待ちの列がそろう", () => {
    const overview = overviewAfter([requestEvent(), DENIED])

    expect(overview.status).toBe("awaiting-answer")
    expect(overview.inquiries.map((inquiry) => inquiry.id)).toEqual(["denied-1"])
  })

  it("許可のお伺いの対象には、コマンドの先頭の cd が残る", () => {
    const overview = overviewAfter([
      requestEvent(),
      {
        kind: "pending-changed",
        pending: [
          {
            kind: "permission",
            id: "ask-command",
            toolName: "Bash",
            input: { command: "cd /架空/作業 && ls" },
          },
        ],
      },
    ])

    expect(overview.inquiries).toMatchObject([{ target: "cd /架空/作業 && ls" }])
  })

  it("最新のやり取りが失敗で終わったときだけ、その理由を持つ", () => {
    const failed = [
      requestEvent(),
      { kind: "turn-finished", outcome: { kind: "failed", cause: { kind: "max-turns" } } },
    ] as const satisfies readonly SessionEvent[]

    expect(overviewAfter(failed)).toMatchObject({
      status: "failed",
      failure: { kind: "max-turns" },
    })
    expect(overviewAfter([...failed, requestEvent()]).failure).toBeUndefined()
  })

  it("レポートの本文・ツールの入出力・許可の中身・添え書き・依頼の文面を載せない", () => {
    const secret = "載せない目印"
    const toolUseId = checkedToolUseId("tool-1")
    const overview = overviewAfter([
      requestEvent(`依頼 ${secret}`),
      {
        kind: "tool-started",
        toolUseId,
        name: "Bash",
        input: { command: `入力 ${secret}` },
        parentToolUseId: undefined,
      },
      { kind: "tool-finished", toolUseId, content: `結果 ${secret}`, isError: false },
      { kind: "partial-utterance", text: `書きかけ ${secret}` },
      reportEvent({ conclusion: `結論 ${secret}` }),
      {
        kind: "pending-changed",
        pending: [
          permissionAsk({ file_path: "/tmp/架空.txt", content: `中身 ${secret}` }),
          {
            kind: "question",
            id: "ask-question",
            questions: [
              question({
                header: `見出し ${secret}`,
                options: [option("A案", { description: secret, preview: secret })],
              }),
            ],
            briefs: [],
            imageSizes: [],
            unshelvedImages: [],
          },
        ],
      },
    ])

    expect(overview.inquiries).toHaveLength(2)
    expect(JSON.stringify(overview)).not.toContain(secret)
  })
})
