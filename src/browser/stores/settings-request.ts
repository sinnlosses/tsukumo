// 設定のモーダルを開いているか、最後に見たページ、開いたときに送る行。開閉はここに1つだけ持つ。
// 最後に見たページは保存しない。タブを開き直すと先頭のページへ戻る（`faceKey` が `undefined` の間は先頭）。

import { create } from "zustand"

import { focusedElement } from "../utils/focus-return.ts"

/** 開く先。ページの key と、そのページの中で送る行の key（行は省ける）。 */
export type SettingsTarget = {
  readonly faceKey: string
  readonly itemKey?: string
}

type SettingsRequestState = {
  readonly open: boolean
  /** 最後に見たページの key。まだ選んでいないときは `undefined`（先頭のページ）。 */
  readonly faceKey?: string
  /** 開いたときに送る行の key。送り終えたら無しに戻す。 */
  readonly itemKey?: string
  /** 開いた時点でフォーカスがあった要素。閉じたらここへ戻し、無ければ歯車へ戻す。開いているあいだだけ意味を持つ。 */
  readonly opener?: HTMLElement
  /**
   * ページと行を指定しないと、最後に見たページで開く。
   * `opener` を渡すと、開いた時点のフォーカスの代わりにそれを戻り先に記録する（パレットが開く前の口）。
   */
  readonly openSettings: (target?: SettingsTarget, opener?: HTMLElement) => void
  readonly closeSettings: () => void
  readonly selectFace: (faceKey: string) => void
  readonly clearItem: () => void
}

export const useSettingsRequest = create<SettingsRequestState>()((set) => ({
  open: false,
  openSettings: (target, opener) => {
    // 開いたまま呼ばれたら（設定の探す結果から行へ移るとき）、中の要素を口と取り違えないよう前の口を引き継ぐ。
    set((state) => ({
      open: true,
      opener: state.open ? state.opener : (opener ?? focusedElement()),
      faceKey: target?.faceKey ?? state.faceKey,
      itemKey: target?.itemKey,
    }))
  },
  closeSettings: () => {
    set({ open: false, itemKey: undefined })
  },
  selectFace: (faceKey) => {
    set({ faceKey, itemKey: undefined })
  },
  clearItem: () => {
    set({ itemKey: undefined })
  },
}))
