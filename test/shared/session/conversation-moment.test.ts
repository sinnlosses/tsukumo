import { describe, expect, it } from "vitest"

import { turnResultsOf } from "../../../src/browser/components/page/conversation/domain/turn-result.ts"
import { mainViewTurnsOf } from "../../../src/browser/stores/main-view-turn.ts"
import type { ReportTask, ReportTaskOutcome } from "../../../src/shared/report/report-task.ts"
import {
  type ConversationMoment,
  conversationMoment,
  hasInquiry,
  isExchangeClosed,
  newestTurnResultOf,
  restartRefused,
  type RoomStatus,
  roomStatusOf,
  type TurnResult,
} from "../../../src/shared/session/conversation-moment.ts"
import type { RecordTime, SessionRecord } from "../../../src/shared/session/session-record.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../src/shared/session/session-state.ts"
import { questionPending, question } from "../../fixture/inquiry-pending.ts"
import { laneOf } from "../../fixture/lane.ts"
import {
  asideRecord,
  compactBoundaryRecord,
  detailRecord,
  reactionRecord,
  reportRecord,
  requestRecord,
  speechRecord,
  toolRecord,
  workPlanRecord,
} from "../../fixture/session-record.ts"
import { checkedTaskId } from "../../fixture/task-id.ts"

const REQUESTED: SessionState = { ...INITIAL_SESSION_STATE, records: [requestRecord()] }

const RESTORED = { kind: "restored" } as const satisfies RecordTime

/** 同じレーンの、今のフェーズが `current` のワークプラン。 */
function laneWorkPlanRecord(current: number, phaseSummary = ""): SessionRecord {
  return {
    kind: "lane-work-plan",
    lane: laneOf("lane-a", "t1"),
    phases: ["架空のフェーズA", "架空のフェーズB"],
    phaseIds: [],
    current,
    finishedInGroup: [],
    phaseSummary,
    delegatedRange: { kind: "none" },
    skippedPhases: [],
    awaitingSummary: { kind: "none" },
    time: RESTORED,
  }
}

/** 依頼が無く、渡した記録だけがある状態。 */
function withRecords(...records: readonly SessionRecord[]): SessionState {
  return { ...INITIAL_SESSION_STATE, records }
}

const RUNNING = { kind: "running", startedAt: 0 } as const satisfies SessionState["turn"]

const ENDED = {
  kind: "finished",
  startedAt: 0,
  finishedAt: 100,
  ending: { kind: "ended" },
} as const satisfies SessionState["turn"]

const FAILED = {
  kind: "finished",
  startedAt: 0,
  finishedAt: 100,
  ending: { kind: "failed", failure: { kind: "api-error", error: "server_error" } },
} as const satisfies SessionState["turn"]

describe("conversationMoment", () => {
  it.each<[string, SessionState, ConversationMoment]>([
    ["依頼が1件も無い", INITIAL_SESSION_STATE, "greet"],
    ["依頼のあと動いている", { ...REQUESTED, turn: RUNNING }, "work"],
    [
      "動いていて答え待ちがある",
      {
        ...REQUESTED,
        turn: RUNNING,
        pending: [{ kind: "permission", id: "p1", toolName: "Bash", input: {}, askedAt: 0 }],
      },
      "ask",
    ],
    ["終わってバックグラウンドタスクも無い", { ...REQUESTED, turn: ENDED }, "deliver"],
    ["失敗で終わった", { ...REQUESTED, turn: FAILED }, "stumble"],
    ["セッションが終わった", { ...REQUESTED, turn: ENDED, endedReason: "架空の理由" }, "stumble"],
    [
      "ターンは終わったがバックグラウンドタスクが残っている",
      {
        ...REQUESTED,
        turn: ENDED,
        backgroundTasks: [
          { taskId: checkedTaskId("t1"), kind: "shell", description: "架空のバックグラウンド" },
        ],
      },
      "work",
    ],
    ["/clear で記録が空になった", { ...INITIAL_SESSION_STATE, turn: ENDED }, "greet"],
    [
      "依頼より前のセリフだけがある",
      { ...INITIAL_SESSION_STATE, records: [speechRecord()] },
      "greet",
    ],
    [
      "依頼より前の本文がある（途中から追い始めた）",
      { ...INITIAL_SESSION_STATE, records: [detailRecord()] },
      "deliver",
    ],
    [
      "脇の話への答えでないセリフだけがある",
      withRecords(speechRecord({ answersAside: false })),
      "greet",
    ],
    ["圧縮の区切りだけがある", withRecords(compactBoundaryRecord()), "greet"],
    ["反応だけがある", withRecords(reactionRecord()), "greet"],
    [
      "持ち越したレーンだけがある",
      withRecords({ kind: "lanes-carried", lanes: [], time: RESTORED }),
      "greet",
    ],
    [
      "会話の更新だけがある",
      withRecords({ kind: "conversation-renewed", past: [], time: RESTORED }),
      "greet",
    ],
    ["ワークプランが1件だけある", withRecords(workPlanRecord()), "greet"],
    [
      "ワークプランが2件あってフェーズが移る",
      withRecords(workPlanRecord({ current: 0 }), workPlanRecord({ current: 1 })),
      "greet",
    ],
    [
      "同じレーンのワークプランが2件あってフェーズが移る",
      withRecords(laneWorkPlanRecord(0), laneWorkPlanRecord(1)),
      "greet",
    ],
    ["脇の話がある", withRecords(asideRecord()), "deliver"],
    ["report がある", withRecords(reportRecord()), "deliver"],
    ["本文がある", withRecords(detailRecord()), "deliver"],
    [
      "質問がある",
      withRecords({
        kind: "question",
        toolUseId: "fictional-question",
        questions: [],
        answers: [],
        briefs: [],
        imageSizes: [],
        unshelvedImages: [],
      }),
      "deliver",
    ],
    [
      "失敗で終わった印がある",
      withRecords({ kind: "turn-failure", failure: { kind: "max-turns" } }),
      "deliver",
    ],
    ["止めた印がある", withRecords({ kind: "turn-interrupted" }), "deliver"],
    ["ツールの実行がある", withRecords(toolRecord()), "deliver"],
    ["脇の話への答えがある", withRecords(speechRecord({ answersAside: true })), "deliver"],
    ["書きかけの本文がある", { ...INITIAL_SESSION_STATE, partialUtterance: "架空" }, "deliver"],
    ["書きかけの本文が空白だけ", { ...INITIAL_SESSION_STATE, partialUtterance: " \n " }, "greet"],
  ])("%s", (_label, state, expected) => {
    expect(conversationMoment(state)).toBe(expected)
  })
})

describe("isExchangeClosed と restartRefused は同じ状況を逆に言う", () => {
  const TASK = {
    taskId: checkedTaskId("t1"),
    kind: "shell",
    description: "架空のバックグラウンド",
  } as const

  it.each([
    ["走っている", { ...REQUESTED, turn: RUNNING }, false],
    ["終わって、委譲先も無い", { ...REQUESTED, turn: ENDED }, true],
    [
      "終わったが、委譲先が動いている",
      { ...REQUESTED, turn: ENDED, backgroundTasks: [TASK] },
      false,
    ],
    [
      "走っていて、委譲先も動いている",
      { ...REQUESTED, turn: RUNNING, backgroundTasks: [TASK] },
      false,
    ],
  ] as const)("%s", (_label, state, closed) => {
    expect(isExchangeClosed(state)).toBe(closed)
    expect(restartRefused(state)).toBe(!closed)
  })
})

describe("newestTurnResultOf は画面のやり取りの並びの末尾と同じ結果を出す", () => {
  function taskOf(outcome: ReportTaskOutcome): ReportTask {
    return { kind: "task", id: "架空-1", name: "架空の作業", outcome, genre: "work" }
  }

  const FAILURE = { kind: "turn-failure", failure: { kind: "max-turns" } } as const
  const SHIFT = [
    workPlanRecord({ current: 0 }),
    workPlanRecord({ current: 1, phaseSummary: "架空のまとめ" }),
  ]
  const LANE_SHIFT: readonly SessionRecord[] = [
    laneWorkPlanRecord(0),
    laneWorkPlanRecord(1, "架空のまとめ"),
  ]

  function requested(...records: readonly SessionRecord[]): SessionState {
    return withRecords(requestRecord(), ...records)
  }

  it.each<[string, SessionState, TurnResult]>([
    ["やり取りが無い", INITIAL_SESSION_STATE, "no-report"],
    ["依頼だけで閉じた", requested(), "no-report"],
    ["動いている", { ...requested(), turn: RUNNING }, "working"],
    [
      "答え待ちがある",
      {
        ...requested(),
        turn: RUNNING,
        pending: [{ kind: "permission", id: "p1", toolName: "Bash", input: {}, askedAt: 0 }],
      },
      "awaiting-answer",
    ],
    ["task の無い report", requested(reportRecord()), "done"],
    [
      "答え待ちで締めた report",
      requested(reportRecord("架空の結論", { task: taskOf("awaiting-answer") })),
      "awaiting-answer",
    ],
    [
      "止めた report",
      requested(reportRecord("架空の結論", { task: taskOf("stopped") })),
      "stopped",
    ],
    [
      "後ろの report が前の結果を上書きする",
      requested(reportRecord("架空の結論", { task: taskOf("stopped") }), reportRecord()),
      "done",
    ],
    ["失敗の印がある", requested(reportRecord(), FAILURE), "failed"],
    ["ツールの外の本文だけ", requested(detailRecord()), "done"],
    ["空白だけの本文", requested(detailRecord(" \n ")), "no-report"],
    [
      "閉じたあとに書きかけが残る",
      { ...requested(detailRecord()), partialUtterance: "架空" },
      "no-report",
    ],
    ["閉じたやり取りに書きかけだけ", { ...requested(), partialUtterance: "架空" }, "no-report"],
    ["フェーズのまとめだけ", requested(...SHIFT), "done"],
    [
      "report のあとにフェーズのまとめ",
      requested(reportRecord("架空の結論", { task: taskOf("stopped") }), ...SHIFT),
      "done",
    ],
    ["レーンのフェーズのまとめだけ", requested(...LANE_SHIFT), "done"],
    ["依頼より前の本文だけ", withRecords(detailRecord()), "done"],
    ["前の依頼の report は数えない", requested(reportRecord(), requestRecord()), "no-report"],
  ])("%s", (_label, state, expected) => {
    expect(newestTurnResultOf(state)).toBe(expected)
    expect(turnResultsOf(mainViewTurnsOf(state), conversationMoment(state)).at(-1)).toBe(
      state === INITIAL_SESSION_STATE ? undefined : expected,
    )
  })
})

describe("roomStatusOf", () => {
  it.each<[boolean, TurnResult, RoomStatus]>([
    [true, "working", "awaiting-answer"],
    [false, "working", "working"],
    [false, "failed", "failed"],
    [false, "done", "done"],
    [false, "stopped", "stopped"],
    [false, "awaiting-answer", "none"],
    [false, "no-report", "none"],
  ])("答え待ち %s・結果 %s は %s", (pendingActive, newestResult, expected) => {
    expect(roomStatusOf({ pendingActive, newestResult })).toBe(expected)
  })
})

describe("hasInquiry", () => {
  const DENIAL = {
    toolUseId: "toolu_denied_1",
    toolName: "Bash",
    reason: "架空の理由",
    deniedAt: 0,
  }

  it.each([
    ["答え待ちだけ", { pending: [questionPending([question()])], permissionDenials: [] }, true],
    ["許可の拒否だけ", { pending: [], permissionDenials: [DENIAL] }, true],
    ["どちらも無い", { pending: [], permissionDenials: [] }, false],
  ])("%s は %s", (_label, state, expected) => {
    expect(hasInquiry(state)).toBe(expected)
  })
})
