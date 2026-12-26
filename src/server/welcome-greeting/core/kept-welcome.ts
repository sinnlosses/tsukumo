// 書けた迎えの挨拶と反応の行をサーバに1つの覚えで番号とセッションごとに覚え、同じ番号の同じセッションへ戻る代でそのまま出し直す。
// 続きから迎える代では、残りの差し込み口を持つ挨拶だけを出し直す（持たなければ書かせる側に回す）。
// ディスクには書かない。

import type { WrittenReactionsState } from "../../../shared/recommendation/reaction.ts"
import type { WelcomeGreeting } from "../../../shared/recommendation/welcome-greeting.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import type { WelcomeVisit } from "./welcome-greeting.ts"

/** 代の起こし方（`SessionStart` と同じ形）。 */
export type WelcomeLaunchStart =
  | { readonly kind: "new" }
  | { readonly kind: "resume"; readonly sessionId: SessionId }

/** 書き手が流す出来事。 */
export type WelcomeWritingEvent = Extract<
  SessionEvent,
  { readonly kind: "welcome-greeting-changed" | "reactions-written" }
>

/** サーバに1つ持つ。`Slot` はレジストリの番号の型。 */
export type WelcomeKeeper<Slot> = {
  /** 番号1つぶんの覚えの口。同じ番号なら何度呼んでも同じ覚えを見る。 */
  readonly forSlot: (slot: Slot) => SlotWelcomeKeeper
}

/** 番号1つぶんの覚え。 */
export type SlotWelcomeKeeper = {
  /** 代を起こすたびに呼ぶ。`emit` はその代で受け取る関数。 */
  readonly noteLaunched: (
    start: WelcomeLaunchStart,
    emit: (event: WelcomeWritingEvent) => void,
  ) => KeptWelcomeLaunch
}

/** 代ごとの口。 */
export type KeptWelcomeLaunch = {
  /**
   * このセッションで覚えた挨拶があれば、反応の行（覚えていれば）と一緒に流し直して true。
   * 無いとき、または続きから迎える `visit` で覚えた挨拶が残りを差し込む文を持たないときは、何も流さず false。
   */
  readonly replay: (visit: WelcomeVisit) => boolean
  /** 書き手の出来事を受け取る関数へ流し、書けた挨拶・反応の行を覚える（受け取る関数が代を閉じて捨てても覚える）。 */
  readonly emit: (event: WelcomeWritingEvent) => void
  /** その代で受け取る関数に流れた出来事を観る。`session-info` でセッションIDを結び、`/clear` で覚えた挨拶を外す。 */
  readonly observe: (event: SessionEvent) => void
}

type KeptWelcome = {
  readonly greeting: WelcomeGreeting
  readonly reactions: WrittenReactionsState
}

export function createWelcomeKeeper<Slot>(): WelcomeKeeper<Slot> {
  const keptBySlot = new Map<Slot, Map<SessionId, KeptWelcome>>()
  return {
    forSlot: (slot) => {
      const kept = keptBySlot.get(slot) ?? new Map<SessionId, KeptWelcome>()
      keptBySlot.set(slot, kept)
      return slotWelcomeKeeper(kept)
    },
  }
}

function slotWelcomeKeeper(kept: Map<SessionId, KeptWelcome>): SlotWelcomeKeeper {
  return {
    noteLaunched: (start, emit) => {
      let sessionId: SessionId | undefined = start.kind === "resume" ? start.sessionId : undefined
      let greeting: WelcomeGreeting | undefined = undefined
      let reactions: WrittenReactionsState = { kind: "none" }
      const keep = (): void => {
        if (sessionId === undefined) {
          return
        }
        if (greeting === undefined) {
          kept.delete(sessionId)
          return
        }
        kept.set(sessionId, { greeting, reactions })
      }
      return {
        replay: (visit) => {
          const found = sessionId === undefined ? undefined : kept.get(sessionId)
          if (
            found === undefined ||
            (visit.kind === "resume" && found.greeting.withRemaining === undefined)
          ) {
            return false
          }
          greeting = found.greeting
          reactions = found.reactions
          emit({
            kind: "welcome-greeting-changed",
            state: { kind: "written", greeting: found.greeting },
          })
          if (found.reactions.kind === "written") {
            emit({ kind: "reactions-written", reactions: found.reactions.reactions })
          }
          return true
        },
        emit: (event) => {
          if (event.kind === "welcome-greeting-changed" && event.state.kind === "written") {
            greeting = event.state.greeting
            keep()
          }
          if (event.kind === "reactions-written") {
            reactions = { kind: "written", reactions: event.reactions }
            keep()
          }
          emit(event)
        },
        observe: (event) => {
          if (event.kind === "session-info" && event.sessionId !== sessionId) {
            sessionId = event.sessionId
            keep()
          }
          if (event.kind === "conversation-cleared") {
            greeting = undefined
            keep()
          }
        },
      }
    },
  }
}
