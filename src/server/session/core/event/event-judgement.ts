// 駆動から届いたイベントと、定着の結果に対する、セッションを持つ係の判断。

import type { CharacterPackName } from "../../../../shared/character-pack/character.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import type { SessionState } from "../../../../shared/session/session-state.ts"
import type { ChatConsolidationOutcome } from "../../../chat/core/consolidation/chat-consolidation-writer.ts"

/** 束に登録してブラウザへ配るか。種類ごとの表 {@link BATCHED_BY_KIND} が決める。 */
export function isBatched(event: SessionEvent): boolean {
  return BATCHED_BY_KIND[event.kind]
}

/** 種類ごとに、束に登録してブラウザへ配るか。記録・計測のためだけで姿を変えないイベントは配らない。 */
const BATCHED_BY_KIND = {
  "session-info": true,
  "command-descriptions": true,
  plan: true,
  request: true,
  aside: true,
  "turn-started": true,
  "turn-resumed": true,
  "partial-utterance": true,
  utterance: true,
  speech: true,
  "speak-called": true,
  "speak-drawn": false,
  "speech-rejected": false,
  "speech-counted": false,
  "gate-refused": false,
  "report-drafting": true,
  "report-draft-component": true,
  report: true,
  "report-malformed": true,
  "report-rejected": false,
  "report-counted": false,
  "report-change-summary": true,
  "report-verification": true,
  "report-map": true,
  "work-plan": true,
  "work-plan-called": true,
  "delegate-returned": true,
  "phase-result-called": true,
  "delegate-handed-back": true,
  "workflow-started": true,
  "lane-started": true,
  "lane-returned": true,
  "lane-speech": true,
  "task-notified": true,
  "workflow-step-started": true,
  "workflow-step-finished": true,
  "workflow-progress": true,
  "tool-started": true,
  "tool-finished": true,
  "background-tool-finished": true,
  "delegate-progress": true,
  "progress-nudged": true,
  "pending-changed": true,
  "permission-denied": true,
  "permission-denial-settled": true,
  "question-answered": true,
  "turn-finished": true,
  "api-retry": true,
  "api-error": true,
  "rate-limit-changed": true,
  "token-usage": false,
  // 記録のためのイベントだが MODEL_OUTPUT_EVENT_KINDS に入り、ブラウザの畳み込みでも呼び直し中を下ろす。
  "step-usage": true,
  "conversation-cleared": true,
  "conversation-renewed": true,
  "session-ended": true,
  "project-settings-skipped": true,
  "driver-dormancy-changed": true,
  "scheduled-wakeups-changed": true,
  "model-changed": true,
  "model-effort-support": true,
  "effort-changed": true,
  "permission-mode-changed": true,
  "setting-confirmed": true,
  "tasks-changed": true,
  "recommendation-changed": true,
  "welcome-greeting-changed": true,
  "welcome-greeting-shown": true,
  "intake-reaction-voiced": true,
  "reactions-written": true,
  "waiting-line-due": true,
  "sessions-changed": true,
  "chat-mode-changed": true,
  "chat-topics-changed": true,
  "chat-consolidation-halted": true,
  "remembered-lines-changed": true,
  "items-changed": true,
  "session-default-changed": true,
  "background-models-changed": true,
  "speaking-pace-changed": true,
  "gear-preferences-changed": true,
  "compact-boundary": true,
  "background-tasks-changed": true,
  "usage-review-started": true,
  "usage-review-stage": true,
  "usage-review-result": true,
  "usage-review-ended": true,
  "usage-review-speech": true,
  "usage-proposal-run-started": true,
  "usage-proposal-run-ended": true,
  "usage-proposal-dismissed": true,
  "usage-proposal-adopted": true,
  "diary-written": true,
  "diary-requested": true,
  "diary-drafting": true,
  "diary-failed": true,
  "diary-stage": true,
  "character-changed": true,
} satisfies Record<SessionEvent["kind"], boolean>

/** 定着を起こすパック。起こさないなら `undefined`。 */
export function consolidationPackToStart(
  event: SessionEvent,
  state: SessionState,
): CharacterPackName | undefined {
  return event.kind === "turn-finished" ? state.character?.pack : undefined
}

/**
 * 定着の結果の話題の見出しを今の代へ流してよいか。
 * 書けていて、まだ閉じておらず、いまが雑談で、起こした時点と同じパックのときだけ。
 */
export function mayFlowTopics(
  outcome: ChatConsolidationOutcome,
  closed: boolean,
  state: SessionState,
  packName: CharacterPackName,
): outcome is Extract<ChatConsolidationOutcome, { kind: "written" }> {
  return (
    outcome.kind === "written" && !closed && state.chatMode && state.character?.pack === packName
  )
}
