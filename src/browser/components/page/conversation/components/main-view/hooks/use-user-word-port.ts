// レポートへ渡す口 `UserWordPort` を、「読みにくい語」の登録の手続きから組む。

import type { UserWordPort } from "../../../../../../features/report/user-word-port.ts"
import { useSession } from "../../../../../../stores/session.ts"

const FAILED_REASON = "サーバに繋がらず登録できなかった"

export function useUserWordPort(): UserWordPort {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  return {
    register: async (word) => {
      const result = await dispatchAwaited((client) => client.userPlainWord.register({ word }))
      switch (result.kind) {
        case "ok":
          return { kind: result.value.outcome }
        case "invalid":
          return { kind: "refused", reason: result.reason }
        case "failed":
          return { kind: "refused", reason: FAILED_REASON }
        default:
          return result satisfies never
      }
    },
  }
}
