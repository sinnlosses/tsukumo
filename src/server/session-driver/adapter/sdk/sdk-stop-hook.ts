// `Stop` のフックの登録を組み立てる。

import type { HookCallbackMatcher, HookEvent, StopHookInput } from "@anthropic-ai/claude-agent-sdk"

import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import type { ReportGate } from "../../../report/core/prompt/report-tool.ts"
import type { SessionMode } from "../../core/session-driver.ts"
import { waitForQueuedMessages } from "./queued-message-wait.ts"
import { confirmedSettingEvents } from "./sdk-hook-output.ts"

export type StopHookPorts = {
  readonly mode: SessionMode
  readonly gate: ReportGate
  readonly onEvent: (event: SessionEvent) => void
  readonly onGateBlock: () => void
}

/**
 * `Stop` フックを1つ登録する。
 * モードによらず常に登録する。effort と予約の数を読む口は仕事でも雑談でも要るが、`report` の関所（`createReportGate`）で止めるのは仕事のときだけ。
 * `SubagentStop` には載せない（サブエージェントの `report` は捨てるので、渡し直させても画面に出ない。effort もメインの手元の値だけを読めばよい）。
 *
 * 見届けた設定（{@link confirmedSettingEvents}）と予約された再開の数（{@link scheduledWakeupEvents}）は、ブロック判定より先に読む。
 * 実測は `docs/history/decision.md`「requirements.md 4.1 Claude Code の駆動（スパイクの実測）」。
 *
 * 関所の判定の前に {@link waitForQueuedMessages} で待つ（雑談のときはこの待ちも関所の判定も行わない）。
 */
export function stopHooks({
  mode,
  gate,
  onEvent,
  onGateBlock,
}: StopHookPorts): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  return {
    Stop: [
      {
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "Stop") {
              return {}
            }
            confirmedSettingEvents(input).forEach(onEvent)
            scheduledWakeupEvents(input).forEach(onEvent)
            if (mode.kind !== "work") {
              return {}
            }
            await waitForQueuedMessages()
            const verdict = gate.verdict(input.stop_hook_active)
            if (verdict.kind !== "block") {
              return {}
            }
            onGateBlock()
            return { decision: "block", reason: verdict.reason }
          },
        ],
      },
    ],
  }
}

/** `session_crons` の件数を `scheduled-wakeups-changed` にする。欄が無ければ出さない。予約の中身は会話の内容なので読まない。 */
function scheduledWakeupEvents(input: StopHookInput): readonly SessionEvent[] {
  return input.session_crons === undefined
    ? []
    : [{ kind: "scheduled-wakeups-changed", count: input.session_crons.length }]
}
