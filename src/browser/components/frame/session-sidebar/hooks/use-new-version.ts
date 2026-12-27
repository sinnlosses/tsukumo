// サーバのチェックアウトが、起動したときより新しい版になったかを読む。
// 描いているあいだだけ、ページが見えていれば30秒おきに読み直す。

import { useQuery } from "@tanstack/react-query"

import { SERVER_WIDE_QUERY } from "../../../../lib/query-client.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { useSession } from "../../../../stores/session.ts"

const NEW_VERSION_REFRESH_MS = 30_000

/** 読めるまでと読めないときは false。 */
export function useNewVersion(): boolean {
  const connected = useSession((session) => session.connection === "open")
  const { data } = useQuery({
    ...rpc.worktree.hasNewVersion.queryOptions({ meta: SERVER_WIDE_QUERY, retry: false }),
    // 起こし直したサーバの答えは前のサーバと違う。切れているあいだ外しておくと、繋がり直したときに読み直す。
    enabled: connected,
    refetchInterval: NEW_VERSION_REFRESH_MS,
  })
  return data === true
}
