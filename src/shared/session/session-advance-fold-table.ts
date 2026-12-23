// イベントの種類ごとの畳み方の表の形と、族をまたいで使う畳み方。

import type { SessionEvent } from "./session-event.ts"
import type { SessionState } from "./session-state.ts"

/** 種類ごとの畳み方の表の形。全種類を合わせた表をこの型で受け、種類が欠けると型検査で落ちる。 */
export type SessionEventFolds = {
  readonly [K in SessionEvent["kind"]]: (
    state: SessionState,
    event: Extract<SessionEvent, { readonly kind: K }>,
    at: number,
  ) => SessionState
}

/** 一部の種類だけを持つ表（族の表）の形。 */
export type SessionEventFoldsOf<K extends SessionEvent["kind"]> = Pick<SessionEventFolds, K>

export function keepState(state: SessionState): SessionState {
  return state
}
