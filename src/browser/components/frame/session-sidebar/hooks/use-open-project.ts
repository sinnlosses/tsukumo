// 「プロジェクトを開く」のダイアログの欄の持ち主。パスを送り、受けられたら一覧を読み直して加えた本体のパスを渡す。
// 断られたら理由を出し、入力した値を残す。

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { rpc } from "../../../../stores/rpc.ts"

export type OpenProjectModel = {
  readonly path: string
  /** 断られた理由。無ければ空。 */
  readonly reason: string
  readonly sending: boolean
  readonly onPathChange: (path: string) => void
  readonly onSubmit: () => void
}

export function useOpenProject(options: {
  readonly onAdded: (path: string) => void
  /** 断られた・届かなかったとき。 */
  readonly onRefused: () => void
}): OpenProjectModel {
  const queryClient = useQueryClient()
  const [path, setPath] = useState("")
  const [reason, setReason] = useState("")
  // 応答の前にダイアログが閉じても読み直すよう、`mutate` のコールバックには置かない。
  const send = async (value: string) => {
    const reply = await rpc.worktree.addProject.call({ path: value })
    if (reply.kind !== "refused") {
      void queryClient.invalidateQueries({ queryKey: rpc.worktree.list.key() })
    }
    return reply
  }
  const submission = useMutation({ mutationFn: send })
  const refuse = (notice: string): void => {
    setReason(notice)
    options.onRefused()
  }
  return {
    path,
    reason,
    sending: submission.isPending,
    onPathChange: (value) => {
      setPath(value)
      setReason("")
    },
    onSubmit: () => {
      if (submission.isPending) {
        return
      }
      submission.mutate(path.trim(), {
        onSuccess: (reply) => {
          if (reply.kind === "refused") {
            refuse(reply.reason)
            return
          }
          options.onAdded(reply.path)
        },
        onError: () => {
          refuse("サーバに届かなかった")
        },
      })
    },
  }
}
