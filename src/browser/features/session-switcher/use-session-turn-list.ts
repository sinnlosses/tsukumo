// セッション1件のやり取りの並び（依頼の1行目と結論の1文）を、手続き `sessionDigest.turns` で取りに行く。

import { useQuery } from "@tanstack/react-query"

import type { SessionId } from "../../../shared/session/session-id.ts"
import type { SessionTurnList } from "../../../shared/session/session-turn-list.ts"
import { rpc } from "../../stores/rpc.ts"
import { DIGEST_STALE_MS } from "./use-session-digest.ts"

export type SessionTurnListView = { readonly kind: "loading" } | SessionTurnList

export function useSessionTurnList(sessionId: SessionId): SessionTurnListView {
  const query = useQuery(
    rpc.sessionDigest.turns.queryOptions({
      input: { sessionId },
      staleTime: DIGEST_STALE_MS,
      retry: false,
    }),
  )

  if (query.isPending) {
    return { kind: "loading" }
  }
  return query.data ?? { kind: "unavailable" }
}
