// 作業ツリーの削除のダイアログの段の持ち主。開いたら検査の口を打ち、押されたら削除の口へ送る。
// 答えは送った呼び出しごとの手で受けるので、閉じて外れたあとに届いた答えは捨てる。

import { useMutation } from "@tanstack/react-query"
import { useState } from "react"

import { useMountEffect } from "../../../../hooks/use-mount-effect.ts"
import type { HubOperationReply, RemoveWorktreeRequest } from "../domain/hub-operation.ts"
import {
  INITIAL_WORKTREE_REMOVAL,
  reduceWorktreeRemoval,
  type WorktreeRemoval,
  type WorktreeRemovalInput,
} from "../domain/worktree-removal.ts"
import { inspectWorktree, sendHubOperation } from "../stores/hub-request.ts"

export type WorktreeRemovalModel = {
  readonly state: WorktreeRemoval
  readonly onRemove: () => void
  /** 消しているあいだは閉じない。消したあとに閉じたら読み直す。 */
  readonly onClose: () => void
}

export function useWorktreeRemoval(
  path: string,
  callbacks: { readonly onClose: () => void; readonly onAccepted: () => Promise<void> },
): WorktreeRemovalModel {
  const [state, setState] = useState(INITIAL_WORKTREE_REMOVAL)
  const dispatch = (input: WorktreeRemovalInput): void => {
    setState((current) => reduceWorktreeRemoval(current, input))
  }
  const inspection = useMutation({
    mutationFn: () => inspectWorktree(path, window.location.href),
  })
  const removal = useMutation({
    mutationFn: (body: RemoveWorktreeRequest) =>
      sendHubOperation({ route: "remove-worktree", body }, window.location.href),
  })

  const inspect = (): void => {
    inspection.mutate(undefined, {
      onSuccess: (reply) => {
        dispatch(
          reply.kind === "inspected"
            ? { kind: "inspected", view: reply.view }
            : { kind: "inspect-refused", text: reply.text },
        )
      },
      onError: () => {
        dispatch({ kind: "inspect-refused", text: "検査の答えを読めなかった" })
      },
    })
  }

  const receiveRemoval = (reply: HubOperationReply): void => {
    if (reply.kind === "refused") {
      dispatch({ kind: "remove-refused", text: reply.text })
      inspect()
      return
    }
    if (reply.text === "") {
      callbacks.onClose()
      void callbacks.onAccepted()
      return
    }
    dispatch({ kind: "removed", notice: reply.text })
  }

  useMountEffect(inspect)

  return {
    state,
    onRemove: () => {
      if (state.kind !== "inspected" || state.view.blocked) {
        return
      }
      const { view } = state
      dispatch({ kind: "remove" })
      removal.mutate(
        { path, discard: view.discard, seen: view.seen },
        { onSuccess: receiveRemoval },
      )
    },
    onClose: () => {
      if (state.kind === "removing") {
        return
      }
      callbacks.onClose()
      if (state.kind === "removed") {
        void callbacks.onAccepted()
      }
    },
  }
}
