// サイドシート（サイドバーの左に開く面）で開いている面。
// サイドバーの行（開いている印）と、会話の画面のサイドシートの配置先の両方が読む。

import { create } from "zustand"

/**
 * 開いている面の種類。`task` はタスク1件の詳細、`sort` はドラフトの全件を分類する場面。
 * `previousId` はつながり・本文中の ID で飛んだときだけ持つ、パンくずの「戻る」先（直前の1つだけ）。
 */
export type SideSheetSubject =
  | { readonly kind: "closed" }
  | { readonly kind: "task"; readonly id: string; readonly previousId?: string }
  | { readonly kind: "sort" }

/** サイドバーが出している行の ID を、面の種類ごとに画面の上からの順で。前後の口と ↑↓ の移り先。 */
type SideSheetOrder = { readonly task: readonly string[]; readonly memory: readonly string[] }

type SideSheetState = {
  readonly sheet: SideSheetSubject
  readonly order: SideSheetOrder
  /**
   * つながり・本文中の ID・パンくずで詳細を切り替えるたびに増える。
   * 押した要素は詳細の作り直しで消えてフォーカスが落ちるので、サイドシートの器へ戻す合図にする。
   */
  readonly focusSignal: number
  readonly open: (id: string) => void
  /** 開いている同じタスクなら閉じ、ほかは開く。 */
  readonly toggle: (id: string) => void
  /** ドラフトの分類の場面を開く。すでに開いていれば閉じる。 */
  readonly toggleSort: () => void
  /** `order.task` の隣へ移る。端と、開いているタスクが `order.task` に無いときは動かない。 */
  readonly step: (delta: 1 | -1) => void
  readonly jump: (id: string) => void
  readonly back: () => void
  readonly close: () => void
  /** 渡した種類の並びだけを置き換える。 */
  readonly setOrder: (kind: keyof SideSheetOrder, ids: readonly string[]) => void
}

export const useSideSheet = create<SideSheetState>()((set, get) => ({
  sheet: { kind: "closed" },
  order: { task: [], memory: [] },
  focusSignal: 0,
  open: (id) => {
    set({ sheet: { kind: "task", id } })
  },
  toggle: (id) => {
    const { sheet } = get()
    set({
      sheet: sheet.kind === "task" && sheet.id === id ? { kind: "closed" } : { kind: "task", id },
    })
  },
  toggleSort: () => {
    const { sheet } = get()
    set({ sheet: sheet.kind === "sort" ? { kind: "closed" } : { kind: "sort" } })
  },
  step: (delta) => {
    const { sheet, order } = get()
    if (sheet.kind !== "task") {
      return
    }
    const next = neighborOf(order.task, sheet.id, delta)
    if (next !== undefined) {
      set({ sheet: { kind: "task", id: next } })
    }
  },
  jump: (id) => {
    const { sheet, focusSignal } = get()
    if (sheet.kind !== "task" || sheet.id === id) {
      return
    }
    set({ sheet: { kind: "task", id, previousId: sheet.id }, focusSignal: focusSignal + 1 })
  },
  back: () => {
    const { sheet, focusSignal } = get()
    if (sheet.kind !== "task" || sheet.previousId === undefined) {
      return
    }
    set({ sheet: { kind: "task", id: sheet.previousId }, focusSignal: focusSignal + 1 })
  },
  close: () => {
    set({ sheet: { kind: "closed" } })
  },
  setOrder: (kind, ids) => {
    set((state) => ({ order: { ...state.order, [kind]: ids } }))
  },
}))

/** `order` の上で `id` の隣（`delta` の向き）。端と、`id` が `order` に無いときは無い。 */
export function neighborOf(
  order: readonly string[],
  id: string,
  delta: 1 | -1,
): string | undefined {
  const index = order.indexOf(id)
  return index === -1 ? undefined : order[index + delta]
}
