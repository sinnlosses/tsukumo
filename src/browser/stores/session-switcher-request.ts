// セッションの切り替え画面を開いているか。
// 帯の札と、始め方の一覧の「前のやり取りを見る」のどちらからも開くので、開閉をここに1つだけ持つ。

import { create } from "zustand"

import { focusedElement } from "../utils/focus-return.ts"

type SessionSwitcherRequestState = {
  readonly open: boolean
  /** 開いた時刻（エポックミリ秒）。一覧の「今日」「昨日」の分け方の基準で、開いているあいだだけ意味を持つ。 */
  readonly openedAt: number
  /** 開いた時点でフォーカスがあった要素。閉じたらここへ戻し、無ければ帯の札へ戻す。開いているあいだだけ意味を持つ。 */
  readonly opener?: HTMLElement
  /** `opener` を渡すと、開いた時点のフォーカスの代わりにそれを戻り先に記録する（パレットが開く前の口）。 */
  readonly openSwitcher: (at: number, opener?: HTMLElement) => void
  readonly closeSwitcher: () => void
}

export const useSessionSwitcherRequest = create<SessionSwitcherRequestState>()((set) => ({
  open: false,
  openedAt: 0,
  openSwitcher: (at, given) => {
    // 開いたまま呼ばれたら、切り替え画面の中の要素を口と取り違えないよう前の口を引き継ぐ。
    set((state) => ({
      open: true,
      openedAt: at,
      opener: state.open ? state.opener : (given ?? focusedElement()),
    }))
  },
  closeSwitcher: () => {
    set({ open: false })
  },
}))
