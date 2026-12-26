// 作業ツリーの削除のダイアログの段と、段ごとに出す検査の表・注意・知らせ。

import type {
  RemoveWorktreeReply,
  WorktreeCheck,
  WorktreeInspection,
} from "../../../../../shared/worktree/worktree-removal.ts"

/** `reason` は消さなかった理由。`unreadable` は、検査できないか消せない作業ツリー。 */
export type WorktreeRemovalStage =
  | { readonly kind: "inspecting" }
  | {
      readonly kind: "inspected"
      readonly inspection: WorktreeInspection
      readonly reason?: string
    }
  | { readonly kind: "unreadable"; readonly reason: string }
  | { readonly kind: "removing"; readonly inspection: WorktreeInspection }
  | { readonly kind: "removed"; readonly notice?: string }

/** 検査の表の行。`pending` は、結果を待つあいだの印の無い行。 */
export type WorktreeCheckRow = Omit<WorktreeCheck, "mark"> & {
  readonly mark: WorktreeCheck["mark"] | "pending"
}

type WorktreeRemovalView = {
  readonly checks: readonly WorktreeCheckRow[]
  /** 赤い罫の注意。消さなかった理由があれば、検査の注意より先に出す。 */
  readonly alert?: string
  readonly notice?: string
  /** 消すボタン。`inspection` は、押したら送り返す検査。 */
  readonly submit: {
    readonly label: string
    readonly inspection?: WorktreeInspection
  }
}

const REMOVE_LABEL = "削除"

export function removalStageAfter(reply: RemoveWorktreeReply): WorktreeRemovalStage {
  if (reply.kind === "removed") {
    return { kind: "removed", notice: reply.notice }
  }
  const { reason, inspection } = reply
  return inspection === undefined
    ? { kind: "unreadable", reason }
    : { kind: "inspected", inspection, reason }
}

export function removalViewOf(stage: WorktreeRemovalStage): WorktreeRemovalView {
  switch (stage.kind) {
    case "inspecting":
      return {
        checks: [{ mark: "pending", label: "検査している…", detail: "" }],
        submit: { label: REMOVE_LABEL },
      }
    case "inspected": {
      const { inspection, reason } = stage
      return {
        checks: inspection.checks,
        alert: reason ?? inspection.alert,
        submit: {
          label: inspection.submitLabel,
          inspection: inspection.blocked ? undefined : inspection,
        },
      }
    }
    case "unreadable":
      return { checks: [], alert: stage.reason, submit: { label: REMOVE_LABEL } }
    case "removing":
      return {
        checks: stage.inspection.checks,
        notice: "消している…",
        submit: { label: stage.inspection.submitLabel },
      }
    case "removed":
      return { checks: [], notice: stage.notice, submit: { label: REMOVE_LABEL } }
  }
}
