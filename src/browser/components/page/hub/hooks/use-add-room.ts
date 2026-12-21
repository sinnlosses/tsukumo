// 部屋の追加のダイアログの欄の持ち主。押されたら追加か作成の口へ送り、受けられたら閉じて読み直す。
// 断られたら理由を出して開いたままにする。

import { useMutation } from "@tanstack/react-query"
import { useState } from "react"

import {
  type AddRoomForm,
  type AddRoomFormInput,
  addRoomRequestOf,
  initialAddRoomForm,
  reduceAddRoomForm,
} from "../domain/add-room-form.ts"
import type { AddRoomStart } from "../domain/hub-dialog.ts"
import type { HubOperationRequest } from "../domain/hub-operation.ts"
import type { HubAddRoomChoices } from "../domain/hub-snapshot.ts"
import { sendHubOperation } from "../stores/hub-request.ts"

export type AddRoomModel = {
  readonly form: AddRoomForm
  readonly sending: boolean
  readonly onInput: (input: AddRoomFormInput) => void
  readonly onSubmit: () => void
}

export function useAddRoom(
  choices: HubAddRoomChoices,
  start: AddRoomStart,
  callbacks: { readonly onClose: () => void; readonly onAccepted: () => Promise<void> },
): AddRoomModel {
  const [form, setForm] = useState(() => initialAddRoomForm(choices, start))
  const submission = useMutation({
    mutationFn: (request: HubOperationRequest) => sendHubOperation(request, window.location.href),
  })
  const onInput = (input: AddRoomFormInput): void => {
    setForm((current) => reduceAddRoomForm(current, input, choices))
  }
  return {
    form,
    sending: submission.isPending,
    onInput,
    onSubmit: () => {
      if (submission.isPending) {
        return
      }
      const built = addRoomRequestOf(form, choices)
      if (built.kind === "reason") {
        onInput({ kind: "reason", reason: built.reason })
        return
      }
      submission.mutate(built.request, {
        onSuccess: (reply) => {
          if (reply.kind === "refused") {
            onInput({ kind: "reason", reason: reply.text })
            return
          }
          callbacks.onClose()
          void callbacks.onAccepted()
        },
      })
    },
  }
}
