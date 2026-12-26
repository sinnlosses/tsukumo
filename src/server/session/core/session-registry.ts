// 全セッションを番号つきで持つ持ち物。番号から1件ずつのセッションを引く。
//
// - 番号は空いている最小の正の整数で、claude のセッションの ID とは別。作り始める前に塞ぐので、重なった `add` が同じ番号を取らない
// - 行の並びは `add` を呼んだ順で、状態でも作るのにかかった時間でも動かさない（`Map` の並びがそのまま行の並び）

import { isSessionSlot, type SessionSlot } from "../../../shared/session/session-slot.ts"

export type SessionRegistryEntry<Entry> = {
  readonly slot: SessionSlot
  readonly entry: Entry
}

export type SessionRegistryChange<Entry> =
  | { readonly kind: "added"; readonly added: SessionRegistryEntry<Entry> }
  | { readonly kind: "removed"; readonly slot: SessionSlot }
  | { readonly kind: "selected"; readonly slot: SessionSlot }

export type SessionRegistry<Entry> = {
  /** 空いている最小の番号を塞いで `create` に渡し、作れた1件を加える。`create` が投げたら番号を空けて同じ失敗で拒否する。 */
  readonly add: (
    create: (slot: SessionSlot) => Promise<Entry>,
  ) => Promise<SessionRegistryEntry<Entry>>
  /** 作り終えた件を並びの順に返す。 */
  readonly entries: () => readonly SessionRegistryEntry<Entry>[]
  /** 作り終えた1件を返す。無い番号・作り途中の番号には何も返さない。 */
  readonly find: (slot: SessionSlot) => Entry | undefined
  /** 作り終えた1件を外して番号を空ける（閉じるのは呼ぶ側）。無い番号・作り途中の番号には何も返さない。 */
  readonly remove: (slot: SessionSlot) => Entry | undefined
  /** 作り終えた1件を選んだことを知らせる。どの件を選んでいるかは持たない。 */
  readonly select: (slot: SessionSlot) => void
  /** 作り終えた件が加わった・外れた・選ばれたあとに `listener` を同期で呼ぶ。外すための関数を返す。 */
  readonly watch: (listener: (change: SessionRegistryChange<Entry>) => void) => () => void
}

type SlotHolding<Entry> =
  | { readonly kind: "creating" }
  | { readonly kind: "added"; readonly entry: Entry }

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
  return {
    add: async (create) => {
      const slot = vacantSlot()
      holdings.set(slot, { kind: "creating" })
      const added = { slot, entry: await created(slot, create) }
      holdings.set(slot, { kind: "added", entry: added.entry })
      notify({ kind: "added", added })
      return added
    },
    entries: () =>
      [...holdings].flatMap(([slot, holding]) =>
        holding.kind === "added" ? [{ slot, entry: holding.entry }] : [],
      ),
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
