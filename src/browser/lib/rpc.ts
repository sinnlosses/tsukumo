// 手続き（`/rpc`）を呼ぶ型付きの口。型は `rpcContract` から導く（ブラウザはサーバの型を import しない）。
// 起動トークンを付けた URL と `fetch` は呼ぶ側が渡す（照合はサーバの `rpcGuard`）。

import { createORPCClient } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"
import { createTanstackQueryUtils } from "@orpc/tanstack-query"

import type { RpcClient } from "../../shared/rpc.ts"
import type { SessionSlot } from "../../shared/session/session-slot.ts"
import { slotHeaders } from "../../shared/view-server/session-socket.ts"

export type RpcEnvironment = {
  /** 手続きの絶対 URL（起動トークン付き）。 */
  readonly resolveUrl: () => string
  readonly fetch: (request: Request, init?: RequestInit) => Promise<Response>
  /** 画面に描いているセッションの番号。まだ無ければ undefined で、サーバは並びの先頭の件が答える。 */
  readonly shownSlot: () => SessionSlot | undefined
}

/** 手続きごとの `queryOptions` / `key` を持つ口。 */
export type Rpc = ReturnType<typeof createRpc>

export function createRpc(environment: RpcEnvironment) {
  const rpcLink = new RPCLink({
    url: environment.resolveUrl,
    fetch: environment.fetch,
    headers: () => slotHeaders(environment.shownSlot()),
  })
  const rpcClient: RpcClient = createORPCClient(rpcLink)
  return createTanstackQueryUtils(rpcClient)
}
