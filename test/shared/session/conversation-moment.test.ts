import { describe, expect, it } from "vitest"

import {
  type ConversationMoment,
  conversationMoment,
  isExchangeClosed,
  restartRefused,
} from "../../../src/shared/session/conversation-moment.ts"
import type { RecordTime, SessionRecord } from "../../../src/shared/session/session-record.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../src/shared/session/session-state.ts"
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
function laneWorkPlanRecord(current: number): SessionRecord {
  return {
    kind: "lane-work-plan",
    lane: laneOf("lane-a", "t1"),
    phases: ["架空のフェーズA", "架空のフェーズB"],
    phaseIds: [],
    current,
    finishedInGroup: [],
    phaseSummary: "",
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
          { taskId: checkedTaskId("t1"), kind: "shell", description: "架空の背景" },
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
  const TASK = { taskId: checkedTaskId("t1"), kind: "shell", description: "架空の背景" } as const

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
