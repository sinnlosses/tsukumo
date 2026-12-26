// ページを開いた URL が、最初に選ぶセッションを番号で名指しているかを読む。

import { isSessionSlot, type SessionSlot } from "../../shared/session/session-slot.ts"
import { SESSION_SLOT_QUERY_NAME } from "../../shared/view-server/session-socket.ts"

/** 名指された番号と、名指しを外した URL。名指しが無いか番号として読めなければ undefined。 */
export function namedSlotOf(
  pageUrl: string,
): { readonly slot: SessionSlot; readonly restUrl: string } | undefined {
  const url = new URL(pageUrl)
  const slot = Number(url.searchParams.get(SESSION_SLOT_QUERY_NAME))
  if (!isSessionSlot(slot)) {
    return undefined
  }
  url.searchParams.delete(SESSION_SLOT_QUERY_NAME)
  return { slot, restUrl: url.href }
}
