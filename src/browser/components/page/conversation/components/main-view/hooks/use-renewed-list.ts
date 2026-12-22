// 会話の更新の一覧の行の材料と、行を押したときの口。
// 押すと切り替え画面をその会話を選んだ状態で開くだけで、会話は切り替えない（切り替えるとループの予約が消える）。

import type { SessionId } from "../../../../../../../shared/session/session-id.ts"
import type { FinishedConversation } from "../../../../../../../shared/session/session-record.ts"
import { shortSessionIds } from "../../../../../../features/session-switcher/session-short-id.ts"
import { useSessionShortIdMap } from "../../../../../../features/session-switcher/use-session-short-id-map.ts"
import { useSessionSwitcherRequest } from "../../../../../../stores/session-switcher-request.ts"
import { nowEpochMilliseconds } from "../../../../../../utils/clock.ts"
import { renewedListOf, type RenewedList } from "../domain/renewed-list.ts"

type RenewedListView = {
  readonly list: RenewedList
  readonly onOpen: (sessionId: SessionId) => void
}

export function useRenewedList(past: readonly FinishedConversation[]): RenewedListView {
  const openSwitcher = useSessionSwitcherRequest((state) => state.openSwitcher)
  // 切り替え画面の短縮IDと同じ値を使う。一覧に無い会話（古くて落ちた会話）は、それらどうしで振る。
  const shortIds = useSessionShortIdMap()
  const own = shortSessionIds(
    past
      .filter((finished) => !shortIds.has(finished.sessionId))
      .map((finished) => finished.sessionId),
  )
  return {
    list: renewedListOf(past, new Map([...own, ...shortIds])),
    onOpen: (sessionId) => {
      openSwitcher(nowEpochMilliseconds(), undefined, sessionId)
    },
  }
}
