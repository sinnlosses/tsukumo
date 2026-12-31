// セッションを選ぶ面のうち、いま開いているもの（題を押した一覧か、切り替え画面）。
// どちらも複数の入口から開くので、開閉をここに1つだけ持つ。

import { create } from "zustand"

import type { SessionId } from "../../shared/session/session-id.ts"
import { focusedElement } from "../utils/focus-return.ts"

type SessionSurface =
  | { readonly kind: "closed" }
  /** 左の列のカードの題を押した一覧。 */
  | {
      readonly kind: "menu"
      /** 開いた時刻（エポックミリ秒）。一覧の「今日」「昨日」の分け方の基準。 */
      readonly openedAt: number
      readonly opener: HTMLElement
    }
  /** 切り替え画面。 */
  | {
      readonly kind: "browser"
      readonly openedAt: number
      /** 開いた時点でフォーカスがあった要素。閉じたらここへ戻し、無ければ帯の札へ戻す。 */
      readonly opener?: HTMLElement
      /** 開いた直後に選んでおく会話。無ければ切り替え画面の既定の選び（いま出しているもの以外でいちばん新しい行）。 */
      readonly chosen?: SessionId
    }

type SessionSwitcherRequestState = {
  readonly surface: SessionSurface
  readonly openMenu: (at: number, opener: HTMLElement) => void
  /**
   * `opener` を渡すと、開いた時点のフォーカスの代わりにそれを戻り先に記録する（パレットが開く前の口）。
   * `chosen` を渡すと、その会話を選んだ状態で開く（会話の更新の一覧の行の口。切り替えはしない）。
   */
  readonly openSwitcher: (at: number, opener?: HTMLElement, chosen?: SessionId) => void
  /** `kind` の面が開いているときだけ閉じる。閉じた知らせは遅れて届くので、入れ替わりに開いた別の面を閉じない。 */
  readonly close: (kind: "menu" | "browser") => void
}

export const useSessionSwitcherRequest = create<SessionSwitcherRequestState>()((set) => ({
  surface: { kind: "closed" },
  openMenu: (at, opener) => {
    set({ surface: { kind: "menu", openedAt: at, opener } })
  },
  openSwitcher: (at, given, chosen) => {
    // 開いたまま呼ばれたら、面の中の要素を口と取り違えないよう前の口を引き継ぐ。
    set(({ surface }) => ({
      surface: {
        kind: "browser",
        openedAt: at,
        chosen,
        opener: surface.kind === "closed" ? (given ?? focusedElement()) : surface.opener,
      },
    }))
  },
  close: (kind) => {
    set(({ surface }) => (surface.kind === kind ? { surface: { kind: "closed" } } : {}))
  },
}))
