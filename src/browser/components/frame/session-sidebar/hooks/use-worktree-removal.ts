// 作業ツリーの削除のダイアログの段の持ち主。開いたら検査を読み、押されたら、見せた検査を添えて消すのを頼む。

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type { WorktreeInspection } from "../../../../../shared/worktree/worktree-removal.ts"
import { SERVER_WIDE_QUERY } from "../../../../lib/query-client.ts"
import { useComposerFocus } from "../../../../stores/composer-focus.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { useSessionSidebar } from "../../../../stores/session-sidebar.ts"
import { removalStageAfter, type WorktreeRemovalStage } from "../domain/worktree-removal.ts"

export type WorktreeRemovalModel = {
  readonly stage: WorktreeRemovalStage
  readonly onRemove: (inspection: WorktreeInspection) => void
  /** 消しているあいだは閉じない。知らせることなく消し終えたら、押されなくても閉じる。 */
  readonly onClose: () => void
}

export function useWorktreeRemoval(
  path: string,
  callbacks: { readonly onClose: () => void },
): WorktreeRemovalModel {
  const queryClient = useQueryClient()
  const opening = useInspectionStage(path)
  const [attempted, setAttempted] = useState<WorktreeRemovalStage | "none">("none")
  const stage = attempted === "none" ? opening : attempted
  const removal = useMutation(
    rpc.worktree.remove.mutationOptions({
      onSettled: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: rpc.worktree.list.key() }),
          queryClient.invalidateQueries({ queryKey: rpc.worktree.states.key() }),
        ]),
    }),
  )
  const closeAfterRemoval = (): void => {
    callbacks.onClose()
    // 押した ⋯ は行ごと消えるので、フォーカスを入力欄へ移す。引き出しはフォーカスを中に留める。
    if (useSessionSidebar.getState().placement.kind === "beside") {
      useComposerFocus.getState().requestFocus()
    }
  }
  return {
    stage,
    onRemove: (inspection) => {
      setAttempted({ kind: "removing", inspection })
      removal.mutate(
        { path, discard: inspection.seen.uncommittedCount > 0, seen: inspection.seen },
        {
          onSuccess: (reply) => {
            if (reply.kind === "removed" && reply.notice === undefined) {
              closeAfterRemoval()
            } else {
              setAttempted(removalStageAfter(reply))
            }
          },
          onError: () => {
            setAttempted({
              kind: "inspected",
              inspection,
              reason: "サーバの答えを受け取れなかった。消えたかどうかはサイドバーの一覧で確かめる",
            })
          },
        },
      )
    },
    onClose: () => {
      if (stage.kind === "removed") {
        closeAfterRemoval()
      } else if (stage.kind !== "removing") {
        callbacks.onClose()
      }
    },
  }
}

/** 検査は開くたびに読み直し、開いているあいだは、見せた結果が変わらないよう読み直さない。 */
function useInspectionStage(path: string): WorktreeRemovalStage {
  const { data, isPending } = useQuery(
    rpc.worktree.inspect.queryOptions({
      input: { path },
      meta: SERVER_WIDE_QUERY,
      retry: false,
      staleTime: Infinity,
      gcTime: 0,
    }),
  )
  if (isPending) {
    return { kind: "inspecting" }
  }
  if (data === undefined) {
    return { kind: "unreadable", reason: "検査の結果を受け取れなかった" }
  }
  return data.kind === "refused"
    ? { kind: "unreadable", reason: data.reason }
    : { kind: "inspected", inspection: data.inspection }
}
