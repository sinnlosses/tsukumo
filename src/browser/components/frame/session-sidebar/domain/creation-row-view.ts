// 作っている最中か、作るのに失敗した作業ツリーの行に出す字。

import type {
  CreationStep,
  WorktreeCreation,
} from "../../../../../shared/worktree/worktree-creation.ts"

export type CreationRowView = {
  readonly status: "starting" | "failed"
  readonly label: string
  readonly note: string
}

const STEP_NOTES = {
  fetch: "origin の変更を取り込んでいる（git fetch）…",
  add: "作業ツリーを作っている（git worktree add）…",
  install: "依存を入れている（pnpm install）…",
  open: "セッションを起こしている…",
} as const satisfies Record<CreationStep, string>

export function creationRowViewOf({ state }: WorktreeCreation): CreationRowView {
  switch (state.kind) {
    case "creating":
      return { status: "starting", label: "作成中", note: STEP_NOTES[state.step] }
    case "creation-failed":
      return { status: "failed", label: "失敗", note: state.message }
  }
}
