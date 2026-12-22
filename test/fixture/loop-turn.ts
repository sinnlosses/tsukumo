// 自分の依頼文で自分を起こすループが、1件を終えて閉じるまでのイベント（値はすべて架空）。

import type {
  ReportCalledEvent,
  SessionEvent,
  SessionEventOfKind,
} from "../../src/shared/session/session-event.ts"
import { reportEvent } from "./report-event.ts"
import { requestEvent, sessionInfoEvent } from "./session-event.ts"
import { checkedToolUseId } from "./tool-use-id.ts"

/** ループの依頼文。診断の記録に出てはいけない目印も兼ねる。 */
export const LOOP_REQUEST = "架空のループの依頼・青い傘"

export const TURN_COMPLETED = {
  kind: "turn-finished",
  outcome: { kind: "completed" },
} as const satisfies SessionEvent

export const FINISHED_TASK_REPORT: ReportCalledEvent = reportEvent({
  toolUseId: "fictional-loop-report",
  task: { kind: "task", id: "bd-a1", name: "架空のタスク", outcome: "finished", genre: "work" },
  favor: "架空の用件",
})

/** `ScheduleWakeup` の呼び出し1回（始まりと終わり）。引数の既定は、ループの依頼文で起こす予約。 */
export function wakeupCall(
  overrides: {
    readonly input?: unknown
    readonly isError?: boolean
    readonly parentToolUseId?: SessionEventOfKind<"tool-started">["parentToolUseId"]
  } = {},
): readonly SessionEvent[] {
  const { input = { delaySeconds: 60, prompt: LOOP_REQUEST }, isError = false } = overrides
  const toolUseId = checkedToolUseId("fictional-wakeup")
  return [
    {
      kind: "tool-started",
      toolUseId,
      name: "ScheduleWakeup",
      input,
      parentToolUseId: overrides.parentToolUseId,
    },
    { kind: "tool-finished", toolUseId, content: "架空の結果", isError },
  ]
}

export function scheduledWakeups(count: number): SessionEvent {
  return { kind: "scheduled-wakeups-changed", count }
}

/** ループのターン1つ。`turn-finished` を畳むと、会話を更新してよい姿になる。 */
export const FINISHED_LOOP_TURN: readonly SessionEvent[] = [
  sessionInfoEvent(),
  requestEvent(LOOP_REQUEST),
  ...wakeupCall(),
  FINISHED_TASK_REPORT,
  scheduledWakeups(1),
  TURN_COMPLETED,
]
