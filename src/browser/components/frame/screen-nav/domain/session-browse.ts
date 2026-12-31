// 切り替え画面の並べ方と選びの状態と、その遷移。

import type { SessionBrowserFilter } from "../../../../features/session-switcher/session-browser-group.ts"

/** 描く件数の初めの上限で、描く行を増やす1回分でもある。 */
const ROW_STEP = 100

export type SessionBrowse = SessionBrowserFilter & {
  /** 描く件数の上限。 */
  readonly limit: number
  /** 選んだ行の鍵。 */
  readonly pickedKey?: string
  /** 一覧と1件のまとめのどちらか1つだけを描く狭い画面で、描いているほう。広い画面は両方を描くので読まない。 */
  readonly pane: "list" | "summary"
}

type SessionBrowseEvent =
  | { readonly kind: "narrowed"; readonly change: Partial<SessionBrowserFilter> }
  /** 行を押した。 */
  | { readonly kind: "picked"; readonly key: string }
  /** ↑↓ で選びを動かした。 */
  | { readonly kind: "moved"; readonly key: string }
  /** まとめから一覧へ戻った。 */
  | { readonly kind: "returned" }
  /**
   * 描く行を増やす。`key` は増えたあとに選んでおく行。
   * 渡さないと、前に選んで描かれなくなっていた行が増えた分に現れたとき、選びがそこへ移る。
   */
  | { readonly kind: "extended"; readonly key?: string }

/** 絞っていない状態。`index` は開いた直後に選んでおく行の、描く順での位置で、その行が入る件数から始める。 */
export function openedSessionBrowse(opened: {
  readonly pickedKey?: string
  readonly index: number
}): SessionBrowse {
  return {
    ...UNFILTERED,
    limit: Math.max(1, Math.ceil((opened.index + 1) / ROW_STEP)) * ROW_STEP,
    pickedKey: opened.pickedKey,
    pane: "list",
  }
}

export function nextSessionBrowse(state: SessionBrowse, event: SessionBrowseEvent): SessionBrowse {
  switch (event.kind) {
    case "narrowed":
      return { ...state, ...event.change, limit: ROW_STEP, pane: "list" }
    case "picked":
      return { ...state, pickedKey: event.key, pane: "summary" }
    case "moved":
      return { ...state, pickedKey: event.key }
    case "returned":
      return { ...state, pane: "list" }
    case "extended":
      return { ...state, limit: extendedLimit(state), pickedKey: event.key }
  }
}

export function extendedLimit(state: SessionBrowse): number {
  return state.limit + ROW_STEP
}

export const UNFILTERED = {
  axis: "day",
  scope: "all",
  query: "",
} as const satisfies SessionBrowserFilter
