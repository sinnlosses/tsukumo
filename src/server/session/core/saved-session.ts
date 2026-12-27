// セッションレジストリの保存の1行の型。
// 持つのは番号・cwd・パック・モード・claude のセッションの ID だけで、会話の本文も端末の環境も入れない。

import type { CharacterPackName } from "../../../shared/character-pack/character.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import type { SessionSlot } from "../../../shared/session/session-slot.ts"

/** 並びの順は行の並びが持つ。 */
export type SavedSession = {
  readonly slot: SessionSlot
  readonly cwd: string
  readonly pack?: CharacterPackName
  readonly chat: boolean
  /** まだ claude のセッションが起きていなければ無い。 */
  readonly sessionId?: SessionId
}
