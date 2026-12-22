// 会話の更新（`/clear` を送り、会話が消えたあとに同じ依頼文を送り直す）の進みを、駆動1代ぶん持つ見張り。
// 更新してよいかは `loopRenewalOf` が状態から決める。ここが持つのは更新の途中だけ。

import type { LoopRenewalSkipReason } from "../../../../shared/diagnostic/loop-renewal.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import type { FinishedConversation } from "../../../../shared/session/session-record.ts"
import type { SessionState } from "../../../../shared/session/session-state.ts"
import type { SessionDriver } from "../../../session-driver/core/session-driver.ts"
import { type LoopRenewal, loopRenewalOf } from "../loop-renewal.ts"
import type { EventReception } from "../session-manager-port.ts"

/**
 * 会話の更新の相。
 *
 * - `watching`: 更新していない
 * - `clearing`: `/clear` を送り、会話が消えた合図を待っている
 * - `cleared`: 会話が消え、`/clear` 自身のターンの終わりを待っている
 */
type RenewalPhase =
  | { readonly kind: "watching" }
  | {
      readonly kind: "clearing"
      readonly loopRequest: string
      readonly past: readonly FinishedConversation[]
    }
  | { readonly kind: "cleared"; readonly loopRequest: string }

type RenewalEffect =
  | { readonly kind: "none" }
  | { readonly kind: "clear" }
  | { readonly kind: "announce"; readonly past: readonly FinishedConversation[] }
  | { readonly kind: "resend"; readonly loopRequest: string }
  | { readonly kind: "note-skipped"; readonly reason: LoopRenewalSkipReason }

type RenewalStep = { readonly phase: RenewalPhase; readonly effect: RenewalEffect }

export type LoopRenewalWatch = {
  /**
   * 代が畳んだイベントと、畳んだあとの姿を渡す。
   * 見張りが送った `/clear` で会話が消えた合図のときだけ `renewed` を返す。
   */
  readonly observe: (event: SessionEvent, state: SessionState) => Exclude<EventReception, "dropped">
}

export function createLoopRenewalWatch(ports: {
  readonly driver: () => Pick<SessionDriver, "prompt" | "promptWithoutRecord"> | undefined
  readonly announce: (past: readonly FinishedConversation[]) => void
  readonly noteSkipped: (reason: LoopRenewalSkipReason) => void
}): LoopRenewalWatch {
  let phase: RenewalPhase = WATCHING

  const run = (effect: RenewalEffect): void => {
    switch (effect.kind) {
      case "none":
        return
      case "clear":
        ports.driver()?.promptWithoutRecord(CLEAR_COMMAND)
        return
      case "announce":
        ports.announce(effect.past)
        return
      case "resend":
        ports
          .driver()
          ?.prompt({ text: effect.loopRequest, images: [], documents: [] }, "resent-request")
        return
      case "note-skipped":
        ports.noteSkipped(effect.reason)
    }
  }

  return {
    observe: (event, state) => {
      const step = stepRenewal(phase, event, state)
      // 駆動も `announce` もイベントをその場で流し返し、この `observe` が入れ子で呼ばれる。相は効果より先に進める。
      phase = step.phase
      run(step.effect)
      return step.effect.kind === "announce" ? "renewed" : "received"
    },
  }
}

const CLEAR_COMMAND = "/clear"

const WATCHING = { kind: "watching" } as const satisfies RenewalPhase

const NO_EFFECT = { kind: "none" } as const satisfies RenewalEffect

function stepRenewal(phase: RenewalPhase, event: SessionEvent, state: SessionState): RenewalStep {
  switch (phase.kind) {
    case "watching":
      return event.kind === "turn-finished"
        ? stepByJudgement(loopRenewalOf(state))
        : { phase, effect: NO_EFFECT }
    case "clearing":
      if (event.kind === "conversation-cleared") {
        return {
          phase: { kind: "cleared", loopRequest: phase.loopRequest },
          effect: { kind: "announce", past: phase.past },
        }
      }
      // `/clear` が効かずに終わったターン。同じ記録で判定し直すと、`/clear` を送り続ける。
      return event.kind === "turn-finished" || abandonsRenewal(event)
        ? { phase: WATCHING, effect: NO_EFFECT }
        : { phase, effect: NO_EFFECT }
    case "cleared":
      if (event.kind === "turn-finished") {
        return { phase: WATCHING, effect: { kind: "resend", loopRequest: phase.loopRequest } }
      }
      return { phase: abandonsRenewal(event) ? WATCHING : phase, effect: NO_EFFECT }
  }
}

function stepByJudgement(renewal: LoopRenewal): RenewalStep {
  switch (renewal.kind) {
    case "no-loop":
      return { phase: WATCHING, effect: NO_EFFECT }
    case "none":
      return { phase: WATCHING, effect: { kind: "note-skipped", reason: renewal.reason } }
    case "ready":
      return {
        phase: { kind: "clearing", loopRequest: renewal.loopRequest, past: renewal.past },
        effect: { kind: "clear" },
      }
  }
}

/** 更新の途中で届いたら、依頼文を送り直さないイベント。送り直さなくても、残った予約がループを続ける。 */
function abandonsRenewal(event: SessionEvent): boolean {
  return event.kind === "request" || event.kind === "aside" || event.kind === "session-ended"
}
