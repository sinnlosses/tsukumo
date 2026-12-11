// レポートへ渡す口 `UserWordPort` を、「読みにくい語」の一覧・登録・外すの手続きから組む。
// 登録か外すが返ったら、結果によらず一覧を引き直す。ほかの部屋での変更は、マウント時とフォーカス時の引き直しで追う。

import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { UserWordPort } from "../../../../../../features/report/user-word-port.ts"
import { rpc } from "../../../../../../stores/rpc.ts"
import { useSession } from "../../../../../../stores/session.ts"

const REGISTER_FAILED_REASON = "サーバに繋がらず登録できなかった"
const UNREGISTER_FAILED_REASON = "サーバに繋がらず外せなかった"

export function useUserWordPort(): UserWordPort {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const queryClient = useQueryClient()
  const list = useQuery(rpc.userPlainWord.list.queryOptions({ retry: false }))
  const refreshList = (): void => {
    void queryClient.invalidateQueries({ queryKey: rpc.userPlainWord.list.queryKey() })
  }
  return {
    registered: new Set(list.data ?? []),
    register: async (word) => {
      const result = await dispatchAwaited((client) => client.userPlainWord.register({ word }))
      refreshList()
      switch (result.kind) {
        case "ok":
          return { kind: result.value.outcome }
        case "invalid":
          return { kind: "refused", reason: result.reason }
        case "failed":
          return { kind: "refused", reason: REGISTER_FAILED_REASON }
        default:
          return result satisfies never
      }
    },
    unregister: async (word) => {
      const result = await dispatchAwaited((client) => client.userPlainWord.unregister({ word }))
      refreshList()
      switch (result.kind) {
        case "ok":
          return { kind: result.value.outcome }
        case "invalid":
          return { kind: "refused", reason: result.reason }
        case "failed":
          return { kind: "refused", reason: UNREGISTER_FAILED_REASON }
        default:
          return result satisfies never
      }
    },
  }
}
