// `query()` が返すメッセージの反復。内部イベントに変えて駆動の出口へ流す。
// 会話の内容がここを通る。stderr に出すのは、Claude Code の催促が届いたという事実の1行だけ。

import { expressionNames as toExpressionNames } from "../../../../shared/character-pack/expression-choice.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import type { SessionId } from "../../../../shared/session/session-id.ts"
import type { ReportDraftIntake } from "../../../report/core/body/draft-component-intake.ts"
import type { ReportGate } from "../../../report/core/prompt/report-tool.ts"
import { type CallReview, passRelayedEvents } from "../../core/call-review.ts"
import type { DenialGrants } from "../../core/denial-grant.ts"
import type { InterruptMark } from "../../core/interrupt-mark.ts"
import { isSubagentMessage, toSessionEvents } from "../../core/message/sdk-message.ts"
import type { PromptDelayWatch } from "../../core/prompt-delay.ts"
import type { SessionDriverOptions } from "../../core/session-driver.ts"
import { effectsOfEvent } from "../../core/session/event-effect.ts"
import { consumedInputUuids, type InputLedgerIntake } from "../../core/session/input-ledger.ts"
import type { SessionTitleIntake } from "../../core/session/session-title.ts"
import { isVisibleOutputNudge } from "../../core/visible-output-nudge.ts"
import { runEventEffect } from "./event-effect-run.ts"
import type { SessionTitleWriter } from "./sdk-session.ts"

/**
 * Claude Code の催促が届いたときに stderr へ出す1行。固定の文面だけ（届いたメッセージの中身は写さない）。
 * 出たら `CLAUDE_CODE_TERMINAL_MCP_TOOLS` が Claude Code の更新で効かなくなっている（`isVisibleOutputNudge`）。
 */
const VISIBLE_OUTPUT_NUDGE_NOTICE =
  "tsukumo: Claude Code が「本文の無い応答」の催促を差し込んだ（CLAUDE_CODE_TERMINAL_MCP_TOOLS が効いていない）\n"

type MessageRelayPorts = {
  readonly session: AsyncIterable<unknown>
  readonly options: SessionDriverOptions
  readonly reportGate: ReportGate
  readonly callReview: CallReview
  readonly titleIntake: SessionTitleIntake
  readonly titleWriter: SessionTitleWriter
  readonly delayWatch: PromptDelayWatch
  readonly interruptMark: InterruptMark
  readonly ledgerIntake: InputLedgerIntake
  readonly draftIntake: ReportDraftIntake
  readonly denials: Pick<DenialGrants, "finishTurn">
}

/**
 * 届いたメッセージを内部イベントに変えて流し続ける。
 * 反復を包む `try`/`catch` はここだけで、反復が終わる・落ちるのどちらもセッションの終わりとして扱う。
 *
 * `report` の関所（`reportGate`）にはメインのメッセージから出たイベントだけを見せる。
 * サブエージェントの本文を数えない。関所を登録していないときも見せるが、判定されないだけ。
 *
 * メインのイベントと、委譲先のメッセージから出た返却は `CallReview` を通す（`passRelayedEvents`）。
 * 呼び出しは同じ呼び出しの結果まで預かり、差し戻した呼び出しを描かない。
 *
 * `titleIntake` が覚えている題（`report` の `title` 引数）もターンの終わりに取り出し、`titleWriter` で書く。
 * 入力の記録（`ledgerIntake`）もメインのメッセージを見て、ターンの終わりに書く。
 * 最後の補足メッセージを受け取ったターンの `turn-finished` には、差し戻しと関所へ渡す前に `asideConsumed` を立てる。
 * 書いている途中の `report` の部品（`draftIntake`）もメインの断片から切り出し、変換したイベントの後ろに並べる。
 * メインのターンが終わったら、そのターンが受け取った入力を `denials` に見せ、使われなかった一度だけの許可を捨てさせる。
 */
export async function relayMessages({
  session,
  options,
  reportGate,
  callReview,
  titleIntake,
  titleWriter,
  delayWatch,
  interruptMark,
  ledgerIntake,
  draftIntake,
  denials,
}: MessageRelayPorts): Promise<void> {
  // セッションIDは `session-info`（ターンのたびに届く）から取り、ターンが終わるたびに印を付け直す（`markSession`）。
  let sessionId: SessionId | undefined = undefined
  try {
    for await (const message of session) {
      const fromMain = !isSubagentMessage(message)
      if (fromMain) {
        delayWatch.received(options.now())
        ledgerIntake.observe(message)
      }
      // 環境変数が効かなくなったことに気づくための1行。届いた事実だけで、中身は写さない。
      if (fromMain && isVisibleOutputNudge(message)) {
        process.stderr.write(VISIBLE_OUTPUT_NUDGE_NOTICE)
      }
      const converted = withAsideConsumed(
        toSessionEvents(message, toExpressionNames(options.expressions), interruptMark.sent()),
        fromMain && ledgerIntake.lastAsideConsumed(message),
      )
      const drafted = fromMain ? draftIntake.observe(message) : []
      const events = passRelayedEvents(callReview, [...converted, ...drafted], fromMain)
      for (const event of events) {
        if (fromMain) {
          reportGate.observe(event)
        }
        if (event.kind === "session-info") {
          sessionId = event.sessionId
        }
        if (fromMain && event.kind === "turn-finished") {
          denials.finishTurn(consumedInputUuids(message))
        }
        interruptMark.observe(event)
        for (const effect of effectsOfEvent(event, fromMain, options.mode, sessionId)) {
          runEventEffect(effect, message, { options, ledgerIntake, titleIntake, titleWriter })
        }
        options.onEvent(event)
      }
    }
    options.onEvent({ kind: "session-ended", reason: "セッションが終了した" })
  } catch (error) {
    options.onEvent({ kind: "session-ended", reason: describeError(error) })
  }
}

/** ターンが最後の補足メッセージを受け取っていたなら、そのメッセージから出た `turn-finished` に印を立てる。 */
function withAsideConsumed(
  events: readonly SessionEvent[],
  consumed: boolean,
): readonly SessionEvent[] {
  return consumed
    ? events.map((event) =>
        event.kind === "turn-finished" ? { ...event, asideConsumed: true } : event,
      )
    : events
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : "原因不明"
}
