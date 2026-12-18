// 記録の畳み込みの等しさを確かめるテストが共有する、伸び・落ち・差し替わる架空のセッション。値はどれも架空。

import type { SessionEvent } from "../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../src/shared/session/session-fold.ts"
import {
  MAX_SESSION_STATE_TURNS,
  type SessionRecord,
} from "../../src/shared/session/session-record.ts"
import { INITIAL_SESSION_STATE, type SessionState } from "../../src/shared/session/session-state.ts"
import { LANE_PLAN, laneOf, laneReturnedEvent, laneStartedEvent } from "./lane.ts"
import { reportEvent } from "./report-event.ts"
import { requestEvent } from "./session-event.ts"
import { checkedTaskId } from "./task-id.ts"
import { checkedToolUseId } from "./tool-use-id.ts"

/** 出来事1件を畳む前と後の記録の並び。`at` は畳んだ時刻。 */
export type LongSessionStep = {
  readonly before: readonly SessionRecord[]
  readonly event: SessionEvent
  readonly at: number
  readonly after: readonly SessionRecord[]
}

/**
 * 架空のセッションを出来事1件ずつ畳み、畳む前と後の記録の並びを返す。
 * 依頼より前のワークプランから始め、最初の依頼のあとで先頭の記録をフェーズの違うワークプランに差し替える。
 * 2つ目の依頼を `finished` の `report` で閉じ、そのあとは同じフェーズの済んでいないワークプランを持つ依頼（「続けて」の鎖）を集計期間より長く続けて、鎖の頭を落とす。
 * 依頼ごとにツールを始めて終え（末尾の記録を同じ位置で差し替える）、委譲の返却・写し・`report` を届け、3つおきにレーンを開いて走らせたまま次の依頼へ持ち越す。
 */
export function* longSessionSteps(): Generator<LongSessionStep> {
  let state: SessionState = INITIAL_SESSION_STATE
  let at = 0
  function* fold(events: readonly SessionEvent[]): Generator<LongSessionStep> {
    for (const event of events) {
      at += 1_000
      const before = state.records
      state = applySessionEvent(state, event, at)
      yield { before, event, at, after: state.records }
    }
  }
  yield* fold([MAIN_PLAN])
  for (const [turn, events] of TURNS.entries()) {
    yield* fold(events)
    if (turn === 0) {
      state = { ...state, records: withOtherHeadPlan(state.records) }
    }
  }
}

/** 同じ記録を持つ、先頭の違う並び。先頭から0〜3件を落とした並びと、最後の依頼の直後とその次から始まる並び。 */
export function suffixesOf(
  records: readonly SessionRecord[],
): readonly (readonly SessionRecord[])[] {
  const afterRequest = records.findLastIndex((record) => record.kind === "request") + 1
  return [0, 1, 2, 3, afterRequest, afterRequest + 1].map((start) => records.slice(start))
}

const MAIN_PLAN = { kind: "work-plan", ...LANE_PLAN, current: 1 } as const satisfies SessionEvent

const TURNS = Array.from({ length: MAX_SESSION_STATE_TURNS.work + 4 }, (_, turn) =>
  turnEvents(turn),
)

function turnEvents(turn: number): readonly SessionEvent[] {
  const toolUseId = checkedToolUseId(`toolu_${String(turn)}`)
  const lane = laneOf(`T-${String(turn)}`, `wf-lane-${String(turn)}`)
  const previousLane = laneOf(`T-${String(turn - 1)}`, `wf-lane-${String(turn - 1)}`)
  return [
    requestEvent(`架空の依頼${String(turn)}`),
    MAIN_PLAN,
    {
      kind: "tool-started",
      toolUseId,
      name: "Bash",
      input: { command: "架空のコマンド" },
      parentToolUseId: undefined,
    },
    { kind: "tool-finished", toolUseId, content: "架空の出力", isError: false },
    ...(turn % 3 === 0
      ? [
          laneStartedEvent(lane),
          laneReturnedEvent(lane, "impl-1", "架空のまとめ。"),
          runningWorkflows([lane.run]),
        ]
      : []),
    ...(turn % 3 === 1
      ? [laneReturnedEvent(previousLane, "accept", "架空のまとめ。"), runningWorkflows([])]
      : []),
    {
      kind: "delegate-returned",
      handback: {
        kind: "phase-done",
        position: { kind: "step", step: "impl-1" },
        summary: "架空のまとめ。",
      },
    },
    {
      kind: "workflow-progress",
      progress: {
        taskId: checkedTaskId("wf-main"),
        phases: [],
        agents: [{ index: 0, agentId: "agent-main", state: "start", phaseTitle: "ship" }],
      },
    },
    reportEvent({
      toolUseId: `toolu_report_${String(turn)}`,
      workPlanClosing: turn === 1 ? "finished" : "none",
    }),
  ]
}

function runningWorkflows(runs: readonly string[]): SessionEvent {
  return {
    kind: "background-tasks-changed",
    tasks: runs.map((run) => ({
      taskId: checkedTaskId(run),
      kind: "workflow",
      description: "架空のワークフロー",
    })),
  }
}

function withOtherHeadPlan(records: readonly SessionRecord[]): readonly SessionRecord[] {
  const [head, ...rest] = records
  if (head?.kind !== "work-plan") {
    throw new Error(`先頭がワークプランの記録でない: ${String(head?.kind)}`)
  }
  return [
    {
      ...head,
      phases: ["架空の別の計画", "架空の別の実装", "架空の別の受け入れ", "架空の別の送り出し"],
    },
    ...rest,
  ]
}
