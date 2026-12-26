// 「セッションを追加」のダイアログの欄の持ち主。押されたら作業ツリーの作成かセッションの追加を頼み、受けられたら閉じる。
// 断られたら理由を出して開いたままにする。

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type { CreationChoice } from "../../../../../shared/worktree/worktree-creation.ts"
import { rpc } from "../../../../stores/rpc.ts"
import {
  type AddSessionForm,
  type AddSessionFormInput,
  type AddSessionRequest,
  addSessionRequestOf,
  type AddSessionStart,
  initialAddSessionForm,
  reduceAddSessionForm,
} from "../domain/add-session-form.ts"
import type { SessionStart } from "./use-session-start.ts"

export type AddSessionModel = {
  readonly form: AddSessionForm
  readonly sending: boolean
  readonly onInput: (input: AddSessionFormInput) => void
  readonly onSubmit: () => void
}

export function useAddSession(options: {
  readonly choices: readonly CreationChoice[]
  readonly vacantPaths: readonly string[]
  readonly start: AddSessionStart
  readonly sessionStart: SessionStart
  readonly onClose: () => void
}): AddSessionModel {
  const { choices, sessionStart } = options
  const queryClient = useQueryClient()
  const [form, setForm] = useState(() =>
    initialAddSessionForm(choices, options.vacantPaths, options.start),
  )
  /** 断られた理由。受けられたら空。 */
  const send = async (
    request: Exclude<AddSessionRequest, { readonly kind: "incomplete" }>,
  ): Promise<string> => {
    if (request.kind === "start") {
      return sessionStart.startWithReply(request.path)
    }
    const reply = await rpc.worktree.create.call(request.request)
    if (reply.kind === "refused") {
      return reply.reason
    }
    sessionStart.awaitCreation(reply)
    void queryClient.invalidateQueries({ queryKey: rpc.worktree.list.key() })
    return ""
  }
  const submission = useMutation({ mutationFn: send })
  const onInput = (input: AddSessionFormInput): void => {
    setForm((current) => reduceAddSessionForm(current, input, choices))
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
      const request = addSessionRequestOf(form, choices)
      if (request.kind === "incomplete") {
        refuse(request.reason)
        return
      }
      submission.mutate(request, {
        onSuccess: (reason) => {
          if (reason === "") {
            options.onClose()
          } else {
            refuse(reason)
          }
        },
        onError: () => {
          refuse("サーバに届かなかった")
        },
      })
    },
  }
}
