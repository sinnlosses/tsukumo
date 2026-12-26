// 作業ツリーの行に出す様子の字の選び方。字そのものはサーバが組む。

import type { WorktreeState } from "../../../../../shared/worktree/worktree-state.ts"

/** 最後の読みが失敗したら `unreadable`。まだ届いていなければ `states` が空。 */
export type WorktreeStateReading =
  | { readonly kind: "read"; readonly states: readonly WorktreeState[] }
  | { readonly kind: "unreadable" }

const UNREADABLE_TEXT = "読めない"

/** 空なら出さない。 */
export function worktreeStateTextOf(reading: WorktreeStateReading, path: string): string {
  if (reading.kind === "unreadable") {
    return UNREADABLE_TEXT
  }
  const state = reading.states.find((candidate) => candidate.path === path)
  if (state === undefined) {
    return ""
  }
  return state.kind === "read" ? state.text : UNREADABLE_TEXT
}
