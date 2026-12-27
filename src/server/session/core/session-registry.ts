// 全セッションを番号つきで持つ持ち物。番号から1件ずつのセッションを引く。
//
// - 番号は空いている最小の正の整数で、claude のセッションの ID とは別。作り始める前に塞ぐので、重なった `add` が同じ番号を取らない
// - 行の並びは `add` を呼んだ順で、状態でも作るのにかかった時間でも動かさない（`Map` の並びがそのまま行の並び）
// - 保存から戻す件は、戻す途中も戻せなかったあとも、保存の行のまま自分の番号と並びを塞ぐ

import type { RestorationFailure } from "../../../shared/session/session-restoration.ts"
import { isSessionSlot, type SessionSlot } from "../../../shared/session/session-slot.ts"
import type { SavedSession } from "./saved-session.ts"

export type SessionRegistryEntry<Entry> = {
  readonly slot: SessionSlot
  readonly entry: Entry
}

/** 番号を塞いでいる、作り途中でない1件。 */
export type SessionHolding<Entry> =
  | { readonly kind: "added"; readonly slot: SessionSlot; readonly entry: Entry }
  | UnfinishedRestoration

type UnfinishedRestoration =
  | { readonly kind: "restoring"; readonly saved: SavedSession }
  | {
      readonly kind: "unrestored"
      readonly saved: SavedSession
      readonly reason: RestorationFailure
    }

export type SessionRegistryChange<Entry> =
  | { readonly kind: "added"; readonly added: SessionRegistryEntry<Entry> }
  | { readonly kind: "removed"; readonly slot: SessionSlot }
  | { readonly kind: "selected"; readonly slot: SessionSlot }
  | { readonly kind: "restorations-changed" }

export type SessionRegistry<Entry> = {
  /** 空いている最小の番号を塞いで `create` に渡し、作れた1件を加える。`create` が投げたら番号を空けて同じ失敗で拒否する。 */
  readonly add: (
    create: (slot: SessionSlot) => Promise<Entry>,
  ) => Promise<SessionRegistryEntry<Entry>>
  /** 保存の行の全番号を、渡した順の「戻す途中」で塞ぐ。ほかの件を加える前に1回だけ呼ぶ。 */
  readonly reserve: (rows: readonly SavedSession[]) => void
  /** 戻す途中の1件を作り、同じ番号と並びのまま加える。`create` が投げたら戻す途中のまま同じ失敗で拒否する。 */
  readonly restore: (slot: SessionSlot, create: () => Promise<Entry>) => Promise<void>
  /** 戻す途中の1件を、戻せなかった件にする。番号は塞いだまま。 */
  readonly giveUp: (slot: SessionSlot, reason: RestorationFailure) => void
  /** 戻せなかった1件を外して番号を空ける。ほかの件には何もせず false。 */
  readonly dismiss: (slot: SessionSlot) => boolean
  /** 作り終えた件を並びの順に返す。 */
  readonly entries: () => readonly SessionRegistryEntry<Entry>[]
  /** 作り終えた件と、保存から戻す途中・戻せなかった件を、並びの順に返す。 */
  readonly holdings: () => readonly SessionHolding<Entry>[]
  /** 作り終えた1件を返す。無い番号・作り途中の番号には何も返さない。 */
  readonly find: (slot: SessionSlot) => Entry | undefined
  /** 作り終えた1件を外して番号を空ける（閉じるのは呼ぶ側）。無い番号・作り途中の番号には何も返さない。 */
  readonly remove: (slot: SessionSlot) => Entry | undefined
  /** 作り終えた1件を選んだことを知らせる。どの件を選んでいるかは持たない。 */
  readonly select: (slot: SessionSlot) => void
  /** 作り終えた件が加わった・外れた・選ばれたあとと、戻す件が変わったあとに `listener` を同期で呼ぶ。外すための関数を返す。 */
  readonly watch: (listener: (change: SessionRegistryChange<Entry>) => void) => () => void
}

type SlotHolding<Entry> =
  | { readonly kind: "creating" }
  | { readonly kind: "added"; readonly entry: Entry }
  | UnfinishedRestoration

export function createSessionRegistry<Entry>(): SessionRegistry<Entry> {
  const holdings = new Map<SessionSlot, SlotHolding<Entry>>()
  const listeners = new Set<(change: SessionRegistryChange<Entry>) => void>()
  const notify = (change: SessionRegistryChange<Entry>): void => {
    for (const listener of listeners) {
      listener(change)
    }
  }
  const vacantSlot = (): SessionSlot => {
    for (let slot = 1; ; slot += 1) {
      if (isSessionSlot(slot) && !holdings.has(slot)) {
        return slot
      }
    }
  }
  const find = (slot: SessionSlot): Entry | undefined => {
    const holding = holdings.get(slot)
    return holding?.kind === "added" ? holding.entry : undefined
  }
  const created = async (
    slot: SessionSlot,
    create: (slot: SessionSlot) => Promise<Entry>,
  ): Promise<Entry> => {
    try {
      return await create(slot)
    } catch (error) {
      holdings.delete(slot)
      throw error
    }
  }
  const settle = (added: SessionRegistryEntry<Entry>): void => {
    holdings.set(added.slot, { kind: "added", entry: added.entry })
    notify({ kind: "added", added })
  }
  return {
    add: async (create) => {
      const slot = vacantSlot()
      holdings.set(slot, { kind: "creating" })
      const added = { slot, entry: await created(slot, create) }
      settle(added)
      return added
    },
    reserve: (rows) => {
      for (const saved of rows) {
        holdings.set(saved.slot, { kind: "restoring", saved })
      }
      notify({ kind: "restorations-changed" })
    },
    restore: async (slot, create) => {
      settle({ slot, entry: await create() })
    },
    giveUp: (slot, reason) => {
      const holding = holdings.get(slot)
      if (holding?.kind === "restoring") {
        holdings.set(slot, { kind: "unrestored", saved: holding.saved, reason })
        notify({ kind: "restorations-changed" })
      }
    },
    dismiss: (slot) => {
      if (holdings.get(slot)?.kind !== "unrestored") {
        return false
      }
      holdings.delete(slot)
      notify({ kind: "restorations-changed" })
      return true
    },
    entries: () =>
      [...holdings].flatMap(([slot, holding]) =>
        holding.kind === "added" ? [{ slot, entry: holding.entry }] : [],
      ),
    holdings: () =>
      [...holdings].flatMap(([slot, holding]): readonly SessionHolding<Entry>[] => {
        switch (holding.kind) {
          case "creating":
            return []
          case "added":
            return [{ kind: "added", slot, entry: holding.entry }]
          case "restoring":
          case "unrestored":
            return [holding]
        }
      }),
    find,
    remove: (slot) => {
      const entry = find(slot)
      if (entry === undefined) {
        return undefined
      }
      holdings.delete(slot)
      notify({ kind: "removed", slot })
      return entry
    },
    select: (slot) => {
      if (find(slot) !== undefined) {
        notify({ kind: "selected", slot })
      }
    },
    watch: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
