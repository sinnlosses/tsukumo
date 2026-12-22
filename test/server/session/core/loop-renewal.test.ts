import { describe, expect, it } from "vitest"

import { loopRenewalOf } from "../../../../src/server/session/core/loop-renewal.ts"
import type { LoopRenewalSkipReason } from "../../../../src/shared/diagnostic/loop-renewal.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import {
  FINISHED_LOOP_TURN,
  FINISHED_TASK_REPORT,
  LOOP_REQUEST,
  scheduledWakeups,
  TURN_COMPLETED,
  wakeupCall,
} from "../../../fixture/loop-turn.ts"
import { reportEvent } from "../../../fixture/report-event.ts"
import { requestEvent, sessionInfoEvent } from "../../../fixture/session-event.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { apply } from "../../../fixture/session-state.ts"
import { checkedTaskId } from "../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../fixture/tool-use-id.ts"
import { permissionPending } from "../../../fixture/work-strip.ts"

const LOOP_STARTED = [sessionInfoEvent(), requestEvent(LOOP_REQUEST)] as const
const LOOP_CLOSED = [scheduledWakeups(1), TURN_COMPLETED] as const

const ASIDE: SessionEvent = {
  kind: "aside",
  text: "架空の補足",
  images: [],
  documents: [],
}

const QUESTION_ANSWERED: SessionEvent = {
  kind: "question-answered",
  toolUseId: "fictional-question",
  questions: [
    {
      header: "確認",
      text: "架空の質問",
      multiSelect: false,
      options: [{ label: "案A", description: "架空の説明", preview: undefined }],
    },
  ],
  answers: [{ kind: "chosen", labels: ["案A"] }],
  briefs: [],
  imageSizes: [],
  unshelvedImages: [],
}

const OTHER_TOOL_CALL: readonly SessionEvent[] = [
  {
    kind: "tool-started",
    toolUseId: checkedToolUseId("fictional-read"),
    name: "Read",
    input: {},
    parentToolUseId: undefined,
  },
  {
    kind: "tool-finished",
    toolUseId: checkedToolUseId("fictional-read"),
    content: "架空の結果",
    isError: false,
  },
]

function reportWithOutcome(outcome: "stopped" | "awaiting-answer"): SessionEvent {
  return reportEvent({
    task: { kind: "task", id: "bd-a1", name: "架空のタスク", outcome, genre: "work" },
  })
}

function judge(...events: readonly SessionEvent[]) {
  return loopRenewalOf(apply(...events))
}

describe("loopRenewalOf", () => {
  it("条件がそろうと、ループの依頼文と、終えた会話の一覧を返す", () => {
    expect(judge(...FINISHED_LOOP_TURN)).toEqual({
      kind: "ready",
      loopRequest: LOOP_REQUEST,
      past: [
        {
          sessionId: "s-1",
          task: { id: "bd-a1", name: "架空のタスク" },
          favor: "架空の用件",
        },
      ],
    })
  })

  it("2件目からは、前の一覧の後ろへ足す", () => {
    const first = {
      sessionId: checkedSessionId("s-0"),
      task: { id: "bd-a0", name: "前の架空のタスク" },
      favor: "",
    }

    expect(
      judge({ kind: "conversation-renewed", past: [first] }, ...FINISHED_LOOP_TURN),
    ).toMatchObject({ kind: "ready", past: [first, { sessionId: "s-1" }] })
  })

  it("report のあとのセリフは、ターンを閉じたかどうかに効かない", () => {
    expect(
      judge(
        ...LOOP_STARTED,
        ...wakeupCall(),
        FINISHED_TASK_REPORT,
        { kind: "speech", text: "架空のセリフ", expression: "default" },
        ...LOOP_CLOSED,
      ).kind,
    ).toBe("ready")
  })

  it.each<readonly [string, readonly SessionEvent[]]>([
    ["予約の無い会話", [...LOOP_STARTED, FINISHED_TASK_REPORT, TURN_COMPLETED]],
    [
      "予約がサブエージェントの中のものだけの会話",
      [
        ...LOOP_STARTED,
        ...wakeupCall({ parentToolUseId: checkedToolUseId("fictional-agent") }),
        FINISHED_TASK_REPORT,
        ...LOOP_CLOSED,
      ],
    ],
  ])("%sはループでない", (_name, events) => {
    expect(judge(...events)).toEqual({ kind: "no-loop" })
  })

  it.each<readonly [LoopRenewalSkipReason, string, readonly SessionEvent[]]>([
    ["chat", "雑談モード", [{ kind: "chat-mode-changed", chat: true }, ...FINISHED_LOOP_TURN]],
    [
      "busy",
      "ターンが失敗で終わった",
      [
        ...FINISHED_LOOP_TURN.slice(0, -1),
        { kind: "turn-finished", outcome: { kind: "failed", cause: { kind: "api-error" } } },
      ],
    ],
    ["busy", "答え待ちがある", [permissionPending("fictional-ask"), ...FINISHED_LOOP_TURN]],
    [
      "busy",
      "拒否への答え待ちがある",
      [
        ...FINISHED_LOOP_TURN.slice(0, -1),
        {
          kind: "permission-denied",
          denial: { toolUseId: "fictional-denied", toolName: "Bash", reason: "架空の理由" },
        },
        TURN_COMPLETED,
      ],
    ],
    [
      "busy",
      "バックグラウンドタスクが動いている",
      [
        ...FINISHED_LOOP_TURN.slice(0, -1),
        {
          kind: "background-tasks-changed",
          tasks: [{ taskId: checkedTaskId("bg-1"), kind: "shell", description: "架空の待ち" }],
        },
        TURN_COMPLETED,
      ],
    ],
    ["not-finished", "report が無い", [...LOOP_STARTED, ...wakeupCall(), ...LOOP_CLOSED]],
    [
      "not-finished",
      "report がタスクに紐付かない",
      [...LOOP_STARTED, ...wakeupCall(), reportEvent(), ...LOOP_CLOSED],
    ],
    [
      "not-finished",
      "report が止めたと言っている",
      [...LOOP_STARTED, ...wakeupCall(), reportWithOutcome("stopped"), ...LOOP_CLOSED],
    ],
    [
      "not-finished",
      "report が答え待ちと言っている",
      [...LOOP_STARTED, ...wakeupCall(), reportWithOutcome("awaiting-answer"), ...LOOP_CLOSED],
    ],
    [
      "not-finished",
      "report のあとにツールを呼んだ",
      [...LOOP_STARTED, ...wakeupCall(), FINISHED_TASK_REPORT, ...OTHER_TOOL_CALL, ...LOOP_CLOSED],
    ],
    [
      "not-finished",
      "report のあとに本文を書いた",
      [
        ...LOOP_STARTED,
        ...wakeupCall(),
        FINISHED_TASK_REPORT,
        { kind: "utterance", text: "架空の本文" },
        ...LOOP_CLOSED,
      ],
    ],
    [
      "not-finished",
      "report のあとに次の依頼のターンが来た",
      [...FINISHED_LOOP_TURN, requestEvent("架空の別の依頼"), TURN_COMPLETED],
    ],
    [
      "not-finished",
      "report のあとに補足メッセージが来た",
      [...FINISHED_LOOP_TURN, ASIDE, TURN_COMPLETED],
    ],
    [
      "not-finished",
      "report のあとに質問に答えた",
      [...FINISHED_LOOP_TURN, QUESTION_ANSWERED, TURN_COMPLETED],
    ],
    [
      "not-finished",
      "report のあとに失敗したターンがある",
      [
        ...FINISHED_LOOP_TURN,
        { kind: "turn-resumed" },
        { kind: "turn-finished", outcome: { kind: "failed", cause: { kind: "api-error" } } },
        { kind: "turn-resumed" },
        TURN_COMPLETED,
      ],
    ],
    [
      "not-finished",
      "report のあとに利用者がターンを中断した",
      [
        ...FINISHED_LOOP_TURN.slice(0, -1),
        { kind: "turn-finished", outcome: { kind: "interrupted" } },
      ],
    ],
    [
      "no-self-wakeup",
      "予約の呼び出しが失敗した",
      [...LOOP_STARTED, ...wakeupCall({ isError: true }), FINISHED_TASK_REPORT, ...LOOP_CLOSED],
    ],
    [
      "no-self-wakeup",
      "最後の呼び出しが予約の取り消し",
      [
        ...LOOP_STARTED,
        ...wakeupCall({ input: { stop: true, prompt: LOOP_REQUEST } }),
        FINISHED_TASK_REPORT,
        ...LOOP_CLOSED,
      ],
    ],
    [
      "no-self-wakeup",
      "予約の文がどの依頼とも違う",
      [
        ...LOOP_STARTED,
        ...wakeupCall({ input: { delaySeconds: 60, prompt: "架空の別の文" } }),
        FINISHED_TASK_REPORT,
        ...LOOP_CLOSED,
      ],
    ],
    [
      "no-self-wakeup",
      "予約の引数に文が無い",
      [
        ...LOOP_STARTED,
        ...wakeupCall({ input: { delaySeconds: 60 } }),
        FINISHED_TASK_REPORT,
        ...LOOP_CLOSED,
      ],
    ],
    [
      "no-self-wakeup",
      "予約が残っていない",
      [...LOOP_STARTED, ...wakeupCall(), FINISHED_TASK_REPORT, scheduledWakeups(0), TURN_COMPLETED],
    ],
    [
      "user-spoke",
      "ループの依頼のあとに別の依頼がある",
      [
        ...LOOP_STARTED,
        TURN_COMPLETED,
        requestEvent("架空の別の依頼"),
        ...wakeupCall(),
        FINISHED_TASK_REPORT,
        ...LOOP_CLOSED,
      ],
    ],
    [
      "user-spoke",
      "ループの依頼のあとに補足メッセージがある",
      [...LOOP_STARTED, ASIDE, ...wakeupCall(), FINISHED_TASK_REPORT, ...LOOP_CLOSED],
    ],
    [
      "user-spoke",
      "ループの依頼のあとに質問へ答えた",
      [...LOOP_STARTED, QUESTION_ANSWERED, ...wakeupCall(), FINISHED_TASK_REPORT, ...LOOP_CLOSED],
    ],
    [
      "user-spoke",
      "ループの依頼に画像が付いている",
      [
        sessionInfoEvent(),
        requestEvent(LOOP_REQUEST, [{ kind: "restored", id: "fictional-image" }]),
        ...wakeupCall(),
        FINISHED_TASK_REPORT,
        ...LOOP_CLOSED,
      ],
    ],
    [
      "user-spoke",
      "ループの依頼に文書が付いている",
      [
        sessionInfoEvent(),
        {
          kind: "request",
          text: LOOP_REQUEST,
          images: [],
          documents: [{ format: "pdf", name: "fictional.pdf", bytes: 1 }],
        },
        ...wakeupCall(),
        FINISHED_TASK_REPORT,
        ...LOOP_CLOSED,
      ],
    ],
  ])("%s: %s", (reason, _name, events) => {
    expect(judge(...events)).toEqual({ kind: "none", reason })
  })
})
