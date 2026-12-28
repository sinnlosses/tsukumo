// 「作業ツリーを追加」のダイアログの欄の持ち主。押されたら作業ツリーの作成を頼み、受けられたら閉じる。
// 断られたら理由を出して開いたままにする。

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type {
  CreateWorktreeRequest,
  CreationChoice,
} from "../../../../../shared/worktree/worktree-creation.ts"
import { rpc } from "../../../../stores/rpc.ts"
import {
  type AddWorktreeForm,
  type AddWorktreeFormInput,
  addWorktreeRequestOf,
  initialAddWorktreeForm,
  reduceAddWorktreeForm,
} from "../domain/add-worktree-form.ts"
import type { SessionStart } from "./use-session-start.ts"

export type AddWorktreeModel = {
  readonly form: AddWorktreeForm
  readonly sending: boolean
  readonly onInput: (input: AddWorktreeFormInput) => void
  readonly onSubmit: () => void
}

export function useAddWorktree(options: {
  readonly choices: readonly CreationChoice[]
  readonly repositoryPath: string
  readonly sessionStart: SessionStart
  /** セッションを始めない作成が受けられた。作る作業ツリーのパスを受ける。 */
  readonly onCreatedOnly: (place: string) => void
  readonly onClose: () => void
}): AddWorktreeModel {
  const { choices, sessionStart } = options
  const queryClient = useQueryClient()
  const [form, setForm] = useState(() => initialAddWorktreeForm(choices, options.repositoryPath))
  const send = async (request: CreateWorktreeRequest) => {
    const reply = await rpc.worktree.create.call(request)
    if (reply.kind === "accepted") {
      if (request.startSession) {
        sessionStart.awaitCreation(reply)
      }
      void queryClient.invalidateQueries({ queryKey: rpc.worktree.list.key() })
    }
    return reply
  }
  const submission = useMutation({ mutationFn: send })
  const onInput = (input: AddWorktreeFormInput): void => {
    setForm((current) => reduceAddWorktreeForm(current, input))
  }
  const refuse = (reason: string): void => {
    onInput({ kind: "reason", reason })
  }
  return {
    form,
    sending: submission.isPending,
    onInput,
    onSubmit: () => {
      if (submission.isPending) {
        return
      }
      const request = addWorktreeRequestOf(form, choices)
      if (request.kind === "incomplete") {
        refuse(request.reason)
        return
      }
      submission.mutate(request.request, {
        onSuccess: (reply) => {
          if (reply.kind === "refused") {
            refuse(reply.reason)
            return
          }
          options.onClose()
          // 閉じる前に頼むと、ダイアログの欄にいるフォーカスを打鍵中と見て移さない。
          if (!request.request.startSession) {
            options.onCreatedOnly(reply.place)
          }
        },
        onError: () => {
          refuse("サーバに届かなかった")
        },
      })
    },
  }
}
