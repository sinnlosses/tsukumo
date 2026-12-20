// サイドバーの行をリポジトリの群に束ね、部屋に番号を振る。外の世界に触らない。
// 番号の決め方はここだけが持ち、サイドバーの行・格子のマス・端末の一覧はどれもこの並びから番号を取る。

import { uniqueBy } from "remeda"

import type { Room, RoomRepository } from "./room-grid.ts"
import type { RoomOwner, RoomSlot, RowOnlySlot, RunningSlot } from "./room-slot.ts"
import type { RepositoryWorktree, WorktreeLane } from "./worktree-list.ts"

/** 番号を持つのは動いている部屋だけ。 */
export type NumberedRoom = {
  readonly number: number
  readonly room: Room
  readonly owner: RoomOwner
}

/** 作業ツリー1つと、それに当たる行の cwd（行に書かれたままの形）。 */
export type PlacedWorktree = RepositoryWorktree & {
  readonly cwds: readonly string[]
}

/**
 * リポジトリ1つの作業ツリーを並べたもの。順は `git worktree list` で、レーンを当てるとレーンの作業ツリーが起点の直後へ移る。
 * `lanesUnreadable` はレーンを読もうとして読めなかった印（どれがレーンの作業ツリーか分からない）。
 */
export type RepositoryWorktrees = {
  readonly repository: RoomRepository
  readonly worktrees: readonly PlacedWorktree[]
  readonly lanesUnreadable?: true
}

/** 作業ツリー1つと、その作業ツリーに当たる部屋・起動中・失敗の行。どれも無ければ部屋の無い作業ツリー。 */
export type GroupWorktree = RepositoryWorktree & {
  readonly rooms: readonly NumberedRoom[]
  readonly rowOnly: readonly RowOnlySlot[]
}

/**
 * 行は `rooms` → `rowOnly`（起動中・失敗。マスと番号を持たない）の順が基本で、`worktrees` があるときは
 * 渡された作業ツリーの順に作業ツリーごとに並べ直す（`groupRows`）。`other` は git の外の群（「ほかのディレクトリ」）。
 */
export type RoomGroup = (
  | { readonly kind: "repository"; readonly repository: RoomRepository }
  | { readonly kind: "other" }
) & {
  readonly rooms: readonly NumberedRoom[]
  readonly rowOnly: readonly RowOnlySlot[]
  readonly worktrees: readonly GroupWorktree[]
}

/** 群の行1つ。部屋の無い作業ツリーは行だけで、番号を持たない。`worktreePath` は行が当たった作業ツリー（当たらなければ無い）。 */
export type GroupRow =
  | { readonly kind: "room"; readonly numbered: NumberedRoom; readonly worktreePath?: string }
  | { readonly kind: "row-only"; readonly slot: RowOnlySlot; readonly worktreePath?: string }
  | { readonly kind: "roomless"; readonly worktree: RepositoryWorktree }
  | { readonly kind: "lane"; readonly worktree: RepositoryWorktree; readonly lane: WorktreeLane }

type SlotBucket = {
  readonly repository?: RoomRepository
  readonly rooms: readonly RunningSlot[]
  readonly rowOnly: readonly RowOnlySlot[]
}

/**
 * 行を `repository.path` ごとの群に束ねる。渡す並びに依らず、部屋のある群は群の中の最も小さいポートの順、
 * 部屋の無い群はそのあとに最も小さい子の番号の順、そのあとに行の無い `repositories`（作業ツリーだけを並べる群）で、`other` は最後。
 * 群の中の部屋は作業ツリーの順（同じ作業ツリーの中と、どの作業ツリーにも当たらない部屋はポートの順）、起動中・失敗の行は子の番号の順。
 * 番号は部屋だけに、この木を前から辿った順（群の中は `groupRows` が描く順）に 1 から振る。行も作業ツリーも無い群は作らない。
 */
export function groupRooms(
  slots: readonly RoomSlot[],
  repositories: readonly RepositoryWorktrees[] = [],
): readonly RoomGroup[] {
  const rooms = slots
    .filter((slot): slot is RunningSlot => slot.kind === "running")
    .toSorted((a, b) => a.room.port - b.room.port)
  const rowOnly = slots
    .filter((slot): slot is RowOnlySlot => slot.kind !== "running")
    .toSorted((a, b) => a.index - b.index)
  const sorted = uniqueBy(
    [
      ...rooms.map(({ room }) => room.repository),
      ...rowOnly.map((slot) => slot.repository),
      ...repositories.map((entry) => entry.repository),
    ].filter((repository): repository is RoomRepository => repository !== undefined),
    (repository) => repository.path,
  )
  const candidates: readonly SlotBucket[] = [
    ...sorted.map((repository) => ({
      repository,
      rooms: rooms.filter(({ room }) => room.repository?.path === repository.path),
      rowOnly: rowOnly.filter((slot) => slot.repository?.path === repository.path),
    })),
    {
      rooms: rooms.filter(({ room }) => room.repository === undefined),
      rowOnly: rowOnly.filter((slot) => slot.repository === undefined),
    },
  ]
  const buckets = candidates.filter(
    (bucket) =>
      bucket.rooms.length + bucket.rowOnly.length > 0 ||
      (bucket.repository !== undefined &&
        repositories.some((entry) => entry.repository.path === bucket.repository?.path)),
  )
  const placedBuckets = buckets.map((bucket) => {
    const entries =
      repositories.find((entry) => entry.repository.path === bucket.repository?.path)?.worktrees ??
      []
    const inWorktrees = entries.map(({ cwds }) =>
      bucket.rooms.filter(({ room }) => cwds.includes(room.cwd)),
    )
    const placed = inWorktrees.flat()
    return {
      bucket,
      entries,
      inWorktrees,
      // `groupRows` が描く順（作業ツリーの順、当たらなかった部屋は最後）
      rooms: [...placed, ...bucket.rooms.filter((slot) => !placed.includes(slot))],
    }
  })
  const ordered = placedBuckets.flatMap((entry) => entry.rooms)
  return placedBuckets.map(({ bucket, entries, inWorktrees, rooms: bucketRooms }) => {
    const numberedBySlot = new Map(
      bucketRooms.map((slot): [RunningSlot, NumberedRoom] => [
        slot,
        { number: ordered.indexOf(slot) + 1, room: slot.room, owner: slot.owner },
      ]),
    )
    const numbered = [...numberedBySlot.values()]
    const toNumbered = (slot: RunningSlot): NumberedRoom[] => {
      const found = numberedBySlot.get(slot)
      return found === undefined ? [] : [found]
    }
    const worktrees = entries.map(({ cwds, ...worktree }, index): GroupWorktree => ({
      ...worktree,
      rooms: (inWorktrees[index] ?? []).flatMap(toNumbered),
      rowOnly: bucket.rowOnly.filter((slot) => cwds.includes(slot.cwd)),
    }))
    return bucket.repository === undefined
      ? { kind: "other", rooms: numbered, rowOnly: bucket.rowOnly, worktrees }
      : {
          kind: "repository",
          repository: bucket.repository,
          rooms: numbered,
          rowOnly: bucket.rowOnly,
          worktrees,
        }
  })
}

/** 群の木を前から辿った、番号の順の部屋の並び。 */
export function roomsInNumberOrder(groups: readonly RoomGroup[]): readonly NumberedRoom[] {
  return groups.flatMap((group) => group.rooms)
}

/**
 * 群の行を描く順に並べる。作業ツリーが無い群は 部屋 → 起動中・失敗 の順。
 * あるときは渡された作業ツリーの順で、作業ツリーごとにその行（部屋・起動中・失敗）か、無ければ部屋の無い行を置き、
 * `lane` のある作業ツリーは `lane` の行を先頭に置き（部屋があればその行が続く）、
 * どの作業ツリーにも当たらなかった行（git が読めなかった）を最後に足す。
 */
export function groupRows(group: RoomGroup): readonly GroupRow[] {
  const placed = group.worktrees.flatMap((worktree) => [...worktree.rooms, ...worktree.rowOnly])
  const rowsOf = (
    rooms: readonly NumberedRoom[],
    rowOnly: readonly RowOnlySlot[],
    worktreePath?: string,
  ): GroupRow[] => {
    const at = worktreePath === undefined ? {} : { worktreePath }
    return [
      ...rooms.map((numbered): GroupRow => ({ kind: "room", numbered, ...at })),
      ...rowOnly.map((slot): GroupRow => ({ kind: "row-only", slot, ...at })),
    ]
  }
  return [
    ...group.worktrees.flatMap(({ rooms, rowOnly, ...worktree }): GroupRow[] => {
      const laneRows: GroupRow[] =
        worktree.lane === undefined ? [] : [{ kind: "lane", worktree, lane: worktree.lane }]
      if (rooms.length + rowOnly.length > 0) {
        return [...laneRows, ...rowsOf(rooms, rowOnly, worktree.path)]
      }
      return laneRows.length > 0 ? laneRows : [{ kind: "roomless", worktree }]
    }),
    ...rowsOf(
      group.rooms.filter((numbered) => !placed.includes(numbered)),
      group.rowOnly.filter((slot) => !placed.includes(slot)),
    ),
  ]
}
