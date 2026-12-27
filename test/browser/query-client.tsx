// 部品とフックのテストが TanStack Query の下で描くための `QueryClient`。
// 失敗した取得を打ち直さないので、失敗の場面がすぐに画面へ出る。

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactElement, ReactNode } from "react"

import { INITIAL_SESSION_STATE, type SessionState } from "../../src/shared/session/session-state.ts"
import { type CommandSpy, putSession } from "./session-store.ts"

export function createTestQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

/** `renderHook` / `render` の `wrapper` に渡す、`client` を配る部品。 */
export function queryClientWrapper(
  client: QueryClient = createTestQueryClient(),
): (props: { children: ReactNode }) => ReactElement {
  return function Wrapper({ children }: { children: ReactNode }): ReactElement {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

/** `queryClientWrapper` に、部品が読む `useSession` の store の用意を添えたもの。 */
export function sessionQueryWrapper(
  client: QueryClient,
  state: SessionState = INITIAL_SESSION_STATE,
  spy: CommandSpy = () => {},
): (props: { children: ReactNode }) => ReactElement {
  putSession(state, spy)
  return queryClientWrapper(client)
}
