// ターンの終わりに会話を更新してよいか（自分の依頼文で自分を起こすループが1件を終えたか）を、`SessionState` だけから決める。
// 読むのは Claude Code の `ScheduleWakeup` の引数と `report` の `task.outcome` で、スキルの名前もコマンドの綴りも見ない。

import { z } from "zod"

import type { LoopRenewalSkipReason } from "../../../shared/diagnostic/loop-renewal.ts"
import type { FinishedConversation, SessionRecord } from "../../../shared/session/session-record.ts"
import type { SessionState } from "../../../shared/session/session-state.ts"

export type LoopRenewal =
  /** メインが `ScheduleWakeup` を一度も呼んでいない会話。 */
  | { readonly kind: "no-loop" }
  | { readonly kind: "none"; readonly reason: LoopRenewalSkipReason }
  | {
      readonly kind: "ready"
      /** 更新した会話へ送り直す依頼文。 */
      readonly loopRequest: string
      /** いまの会話までに終えた会話（古い順。最後がいまの会話）。 */
      readonly past: readonly FinishedConversation[]
    }

/** `state` は `turn-finished` を畳んだ直後の姿。 */
export function loopRenewalOf(state: SessionState): LoopRenewal {
  const { records, session } = state
  const wakeup = records.findLast(isMainWakeupCall)
  if (wakeup === undefined) {
    return { kind: "no-loop" }
  }
  if (state.chatMode) {
    return { kind: "none", reason: "chat" }
  }
  if (session.kind === "starting" || isBusy(state)) {
    return { kind: "none", reason: "busy" }
  }
  const finished = finishedWorkOf(records)
  if (finished === undefined) {
    return { kind: "none", reason: "not-finished" }
  }
  const loopRequest = state.scheduledWakeups === 0 ? undefined : requestWokenBy(wakeup, records)
  if (loopRequest === undefined) {
    return { kind: "none", reason: "no-self-wakeup" }
  }
  if (userSpokeSince(loopRequest, records)) {
    return { kind: "none", reason: "user-spoke" }
  }
  return {
    kind: "ready",
    loopRequest: loopRequest.text,
    past: [...pastOf(records), { sessionId: session.sessionId, ...finished }],
  }
}

type RecordOf<K extends SessionRecord["kind"]> = Extract<SessionRecord, { readonly kind: K }>

const WAKEUP_TOOL_NAME = "ScheduleWakeup"

const continuingWakeupSchema = z.object({
  prompt: z.string(),
  stop: z.literal(false).optional(),
})

/** 後ろにあれば、最後の `report` がこのターンを閉じたと言えない記録。 */
const KINDS_AFTER_CLOSED_REPORT = [
  "tool",
  "detail",
  "request",
  "aside",
  "question",
  "turn-failure",
  "turn-interrupted",
] as const satisfies readonly SessionRecord["kind"][]

const USER_SPEECH_KINDS = [
  "request",
  "aside",
  "question",
] as const satisfies readonly SessionRecord["kind"][]

function isMainWakeupCall(record: SessionRecord): record is RecordOf<"tool"> {
  return record.kind === "tool" && !record.nested && record.name === WAKEUP_TOOL_NAME
}

function isBusy(state: SessionState): boolean {
  return (
    state.turn.kind !== "finished" ||
    state.turn.ending.kind !== "ended" ||
    state.pending.length > 0 ||
    state.permissionDenials.length > 0 ||
    state.backgroundTasks.length > 0
  )
}

function finishedWorkOf(
  records: readonly SessionRecord[],
): Omit<FinishedConversation, "sessionId"> | undefined {
  const report = records.findLast((record) => record.kind === "report")
  if (
    report === undefined ||
    report.task.kind === "none" ||
    report.task.outcome !== "finished" ||
    hasKindAfter(report, records, KINDS_AFTER_CLOSED_REPORT)
  ) {
    return undefined
  }
  return { task: { id: report.task.id, name: report.task.name }, favor: report.favor }
}

/** 予約 `wakeup` が起こすときに渡す文と同じ依頼。予約が立っていない・同じ文の依頼が無ければ無い。 */
function requestWokenBy(
  wakeup: RecordOf<"tool">,
  records: readonly SessionRecord[],
): RecordOf<"request"> | undefined {
  const { status } = wakeup
  if (status.kind !== "finished" || status.result.kind !== "succeeded") {
    return undefined
  }
  const prompt = wakeupPromptOf(wakeup.input)
  return records.findLast(
    (record): record is RecordOf<"request"> => record.kind === "request" && record.text === prompt,
  )
}

/** 予約が起こすときに渡す文。予約を取り消す呼び出しと、形の崩れた引数では無い。 */
function wakeupPromptOf(input: unknown): string | undefined {
  const parsed = continuingWakeupSchema.safeParse(input)
  return parsed.success ? parsed.data.prompt : undefined
}

function userSpokeSince(
  loopRequest: RecordOf<"request">,
  records: readonly SessionRecord[],
): boolean {
  return (
    loopRequest.images.length > 0 ||
    loopRequest.documents.length > 0 ||
    hasKindAfter(loopRequest, records, USER_SPEECH_KINDS)
  )
}

function hasKindAfter(
  record: SessionRecord,
  records: readonly SessionRecord[],
  kinds: readonly SessionRecord["kind"][],
): boolean {
  return records.slice(records.indexOf(record) + 1).some(({ kind }) => kinds.includes(kind))
}

function pastOf(records: readonly SessionRecord[]): readonly FinishedConversation[] {
  return records.findLast((record) => record.kind === "conversation-renewed")?.past ?? []
}
