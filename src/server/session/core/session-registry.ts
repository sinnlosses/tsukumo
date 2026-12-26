// 全セッションを番号つきで持つ持ち物。番号から1件ずつのセッションを引く。
//
// - 番号は空いている最小の正の整数で、claude のセッションの ID とは別。作り始める前に塞ぐので、重なった `add` が同じ番号を取らない
// - 行の並びは `add` を呼んだ順で、状態でも作るのにかかった時間でも動かさない（`Map` の並びがそのまま行の並び）

/** レジストリの中のセッションの番号。作れるのはレジストリだけ。 */
export type SessionSlot = number & { readonly __brand: "SessionSlot" }

export type SessionRegistryEntry<Entry> = {
  readonly slot: SessionSlot
  readonly entry: Entry
}

export type SessionRegistry<Entry> = {
  /** 空いている最小の番号を塞いで `create` に渡し、作れた1件を加える。`create` が投げたら番号を空けて同じ失敗で拒否する。 */
  readonly add: (
    create: (slot: SessionSlot) => Promise<Entry>,
  ) => Promise<SessionRegistryEntry<Entry>>
  /** 作り終えた件を並びの順に返す。 */
  readonly entries: () => readonly SessionRegistryEntry<Entry>[]
  /** 作り終えた1件を外して番号を空ける（閉じるのは呼ぶ側）。無い番号・作り途中の番号には何も返さない。 */
  readonly remove: (slot: SessionSlot) => Entry | undefined
}

type SlotHolding<Entry> =
  | { readonly kind: "creating" }
  | { readonly kind: "added"; readonly entry: Entry }

export function createSessionRegistry<Entry>(): SessionRegistry<Entry> {
  const holdings = new Map<SessionSlot, SlotHolding<Entry>>()
  const vacantSlot = (): SessionSlot => {
    for (let slot = 1; ; slot += 1) {
      if (isSessionSlot(slot) && !holdings.has(slot)) {
        return slot
      }
    }
  }
  return {
    add: async (create) => {
      const slot = vacantSlot()
      holdings.set(slot, { kind: "creating" })
      try {
        const entry = await create(slot)
        holdings.set(slot, { kind: "added", entry })
        return { slot, entry }
      } catch (error) {
        holdings.delete(slot)
        throw error
      }
    },
    entries: () =>
      [...holdings].flatMap(([slot, holding]) =>
        holding.kind === "added" ? [{ slot, entry: holding.entry }] : [],
      ),
    remove: (slot) => {
      const holding = holdings.get(slot)
      if (holding?.kind !== "added") {
        return undefined
      }
      holdings.delete(slot)
      return holding.entry
    },
  }
}

function isSessionSlot(value: number): value is SessionSlot {
  return Number.isInteger(value) && value >= 1
}
