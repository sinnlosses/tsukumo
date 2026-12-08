// サイドシート（サイドバーの左に開く面）で開いている面。
// サイドバーの行（開いている印）と、会話の画面のサイドシートの配置先の両方が読む。

import { create } from "zustand"

/**
 * 開いている面の種類。`task` はタスク1件の詳細、`sort` はドラフトの全件を分類する場面、`memory` は自動の記憶1件。
 * `previousId`・`previousFileName` は本文中のリンク・つながりで飛んだときだけ持つ、パンくずの「戻る」先（直前の1つだけ）。
 */
export type SideSheetSubject =
  | { readonly kind: "closed" }
  | { readonly kind: "task"; readonly id: string; readonly previousId?: string }
  | { readonly kind: "sort" }
  | { readonly kind: "memory"; readonly fileName: string; readonly previousFileName?: string }

/** サイドバーが出している行の鍵を、面の種類ごとに画面の上からの順で。前後の口と ↑↓ の移り先。 */
type SideSheetOrder = { readonly task: readonly string[]; readonly memory: readonly string[] }

type SideSheetState = {
  readonly sheet: SideSheetSubject
  readonly order: SideSheetOrder
  /**
   * つながり・本文中のリンク・パンくずで面を切り替えるたびに増える。
   * 押した要素は面の作り直しで消えてフォーカスが落ちるので、サイドシートの器へ戻す合図にする。
   */
  readonly focusSignal: number
  readonly open: (id: string) => void
  /** 開いている同じタスクなら閉じ、ほかは開く。 */
  readonly toggle: (id: string) => void
  /** ドラフトの分類の場面を開く。すでに開いていれば閉じる。 */
  readonly toggleSort: () => void
  readonly openMemory: (fileName: string) => void
  /** 開いている同じ記憶なら閉じ、ほかは開く。 */
  readonly toggleMemory: (fileName: string) => void
  /** 開いている面の種類の並びで隣へ移る。端と、開いている鍵が並びに無いときは動かない。 */
  readonly step: (delta: 1 | -1) => void
  /** 開いている面と同じ種類の `key` へ移り、いまの鍵を戻る先に持つ。 */
  readonly jump: (key: string) => void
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
  openMemory: (fileName) => {
    set({ sheet: { kind: "memory", fileName } })
  },
  toggleMemory: (fileName) => {
    const { sheet } = get()
    set({
      sheet:
        sheet.kind === "memory" && sheet.fileName === fileName
          ? { kind: "closed" }
          : { kind: "memory", fileName },
    })
  },
  step: (delta) => {
    const { sheet, order } = get()
    const keyed = keyedOf(sheet)
    if (keyed.kind === "unkeyed") {
      return
    }
    const next = neighborOf(order[keyed.of], keyed.key, delta)
    if (next !== undefined) {
      set({ sheet: keyed.subject(next) })
    }
  },
  jump: (key) => {
    const { sheet, focusSignal } = get()
    const keyed = keyedOf(sheet)
    if (keyed.kind === "unkeyed" || keyed.key === key) {
      return
    }
    set({ sheet: keyed.subject(key, keyed.key), focusSignal: focusSignal + 1 })
  },
  back: () => {
    const { sheet, focusSignal } = get()
    const keyed = keyedOf(sheet)
    if (keyed.kind === "unkeyed" || keyed.previousKey === undefined) {
      return
    }
    set({ sheet: keyed.subject(keyed.previousKey), focusSignal: focusSignal + 1 })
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

/** 前後・飛ぶ・戻るで動ける面（`keyed`）の、並びの種類・鍵・戻る先と、同じ種類の面を作る関数。 */
type KeyedSheet =
  | { readonly kind: "unkeyed" }
  | {
      readonly kind: "keyed"
      readonly of: keyof SideSheetOrder
      readonly key: string
      readonly previousKey?: string
      readonly subject: (key: string, previousKey?: string) => SideSheetSubject
    }

function keyedOf(sheet: SideSheetSubject): KeyedSheet {
  switch (sheet.kind) {
    case "task":
      return {
        kind: "keyed",
        of: "task",
        key: sheet.id,
        ...(sheet.previousId === undefined ? {} : { previousKey: sheet.previousId }),
        subject: (id, previousId) => ({
          kind: "task",
          id,
          ...(previousId === undefined ? {} : { previousId }),
        }),
      }
    case "memory":
      return {
        kind: "keyed",
        of: "memory",
        key: sheet.fileName,
        ...(sheet.previousFileName === undefined ? {} : { previousKey: sheet.previousFileName }),
        subject: (fileName, previousFileName) => ({
          kind: "memory",
          fileName,
          ...(previousFileName === undefined ? {} : { previousFileName }),
        }),
      }
    case "closed":
    case "sort":
      return { kind: "unkeyed" }
  }
}
