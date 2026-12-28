// プロジェクトを一覧から外す頼み。断られた理由は、次に外すまで残す。

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { rpc } from "../../../../stores/rpc.ts"

export function useProjectRemoval(): {
  /** 断られた理由。無ければ空。 */
  readonly notice: string
  readonly remove: (path: string) => void
} {
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState("")
  // 応答の前に部品が外れても読み直すよう、`mutate` のコールバックには置かない。
  const send = async (path: string) => {
    const reply = await rpc.worktree.removeProject.call({ path })
    if (reply.kind !== "refused") {
      void queryClient.invalidateQueries({ queryKey: rpc.worktree.list.key() })
    }
    return reply
  }
  const removal = useMutation({ mutationFn: send })
  return {
    notice,
    remove: (path) => {
      setNotice("")
      removal.mutate(path, {
        onSuccess: (reply) => {
          if (reply.kind === "refused") {
            setNotice(reply.reason)
          }
        },
        onError: () => {
          setNotice("サーバに届かなかった")
        },
      })
    },
  }
}
