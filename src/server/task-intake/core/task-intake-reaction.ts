// 登録が完了したときの一言を、送信のときに選択していたセッションへ流す。

import type { SessionEvent } from "../../../shared/session/session-event.ts"
import type { SessionSlot } from "../../../shared/session/session-slot.ts"
import type { TaskIntakeQueuePorts } from "./task-intake-queue.ts"

/** 一言の流し先のセッション。 */
export type IntakeReactionSession = {
  readonly state: () => { readonly chatMode: boolean }
  readonly generation: () => { readonly emit: (event: SessionEvent) => void }
}

/**
 * 呼んだ時点のセッションを覚える。
 * 返る関数は、同じ番号に同じセッションが残っていて雑談中でないときだけ一言を流す。
 */
export function createIntakeReaction(
  sessionOf: (slot: SessionSlot) => IntakeReactionSession | undefined,
): TaskIntakeQueuePorts["prepareReaction"] {
  return (voiceSlot) => {
    const selected = sessionOf(voiceSlot)
    return (line) => {
      if (
        selected === undefined ||
        sessionOf(voiceSlot) !== selected ||
        selected.state().chatMode
      ) {
        return
      }
      selected.generation().emit({ kind: "intake-reaction-voiced", line })
    }
  }
}
