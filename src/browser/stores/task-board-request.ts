// タスクのモーダルを開いているか、開くならどのタスクを選んで開くか。
// モーダルは会話の画面に1つだけ置き、開くボタンはどれもここを通す。

import { create } from "zustand"

import { focusedElement } from "../utils/focus-return.ts"

/** 開いたときに選ぶ行。`first` は一覧の先頭。 */
type TaskBoardFocus = { readonly kind: "first" } | { readonly kind: "task"; readonly id: string }

/** `query` は開いたときに検索欄へ入れておく語（サイドバーの探す欄から持ち込む）。 */
export type TaskBoardRequest =
  | { readonly kind: "closed" }
  | {
      readonly kind: "open"
      readonly focus: TaskBoardFocus
      readonly query: string
      /** 開いた時点でフォーカスがあった要素。閉じたらここへ戻し、無ければ「一覧を見る」へ戻す。 */
      readonly opener?: HTMLElement
    }

type TaskBoardRequestState = {
  readonly request: TaskBoardRequest
  /** `opener` を渡すと、開いた時点のフォーカスの代わりにそれを戻り先に記録する（パレットが開く前の口）。 */
  readonly openList: (query: string, opener?: HTMLElement) => void
  readonly openTask: (id: string, query: string, opener?: HTMLElement) => void
  readonly close: () => void
}

export const useTaskBoardRequest = create<TaskBoardRequestState>()((set) => {
  // 開いたまま呼ばれたら、モーダルの中の要素を口と取り違えないよう前の口を引き継ぐ。
  const open = (focus: TaskBoardFocus, query: string, given?: HTMLElement): void => {
    set(({ request }) => ({
      request: {
        kind: "open",
        focus,
        query,
        opener: request.kind === "open" ? request.opener : (given ?? focusedElement()),
      },
    }))
  }
  return {
    request: { kind: "closed" },
    openList: (query, opener) => {
      open({ kind: "first" }, query, opener)
    },
    openTask: (id, query, opener) => {
      open({ kind: "task", id }, query, opener)
    },
    close: () => {
      set({ request: { kind: "closed" } })
    },
  }
})
