// 記憶の一覧モードを開いているか、開くならどの記憶を選んで開くか。
// 一覧モードは会話の画面に1つだけ置き、開く口はどれもここを通す。

import { create } from "zustand"

import { focusedElement } from "../utils/focus-return.ts"

/** 開いたときに選ぶ行。`first` は一覧の先頭。 */
type AutoMemoryBoardFocus =
  | { readonly kind: "first" }
  | { readonly kind: "entry"; readonly fileName: string }

/** `query` は開いたときに検索欄へ入れておく語（記憶の概要の探す欄から持ち込む）。 */
export type AutoMemoryBoardRequest =
  | { readonly kind: "closed" }
  | {
      readonly kind: "open"
      readonly focus: AutoMemoryBoardFocus
      readonly query: string
      /** 開いた時点でフォーカスがあった要素。閉じたらここへ戻し、無ければ「一覧を見る」へ戻す。 */
      readonly opener?: HTMLElement
    }

type AutoMemoryBoardRequestState = {
  readonly request: AutoMemoryBoardRequest
  readonly openList: (query: string) => void
  readonly openEntry: (fileName: string, query: string) => void
  readonly close: () => void
}

export const useAutoMemoryBoardRequest = create<AutoMemoryBoardRequestState>()((set) => {
  // 開いたまま呼ばれたら、一覧モードの中の要素を口と取り違えないよう前の口を引き継ぐ。
  const open = (focus: AutoMemoryBoardFocus, query: string): void => {
    set(({ request }) => ({
      request: {
        kind: "open",
        focus,
        query,
        opener: request.kind === "open" ? request.opener : focusedElement(),
      },
    }))
  }
  return {
    request: { kind: "closed" },
    openList: (query) => {
      open({ kind: "first" }, query)
    },
    openEntry: (fileName, query) => {
      open({ kind: "entry", fileName }, query)
    },
    close: () => {
      set({ request: { kind: "closed" } })
    },
  }
})
