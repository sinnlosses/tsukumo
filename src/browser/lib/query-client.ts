// 画面の外（フレームを捌く側）からもキャッシュを触れるよう、`QueryClient` はモジュールに1つ置く。

import { type Query, QueryClient } from "@tanstack/react-query"

export const queryClient = new QueryClient()

/** 描いているセッションによらず、サーバに1つの答えの query に付ける `meta`。描く件を替えても取り直さない。 */
export const SERVER_WIDE_QUERY = { serverWide: true } as const

export function isServerWideQuery(query: Query): boolean {
  return query.meta?.["serverWide"] === SERVER_WIDE_QUERY.serverWide
}
