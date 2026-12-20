// サイドバーの行をリポジトリの群に束ね、部屋に番号を振る。外の世界に触らない。
// 番号の決め方はここだけが持ち、サイドバーの行・格子のマス・端末の一覧はどれもこの並びから番号を取る。

import { uniqueBy } from "remeda"

import type { Room, RoomRepository } from "./room-grid.ts"
import type { RoomOwner, RoomSlot, RowOnlySlot, RunningSlot } from "./room-slot.ts"

/** 番号を持つのは動いている部屋だけ。 */
export type NumberedRoom = {
  readonly number: number
  readonly room: Room
  readonly owner: RoomOwner
}

/** 行は `rooms` → `rowOnly`（起動中・失敗。マスと番号を持たない）の順に描く。`other` は git の外の群（「ほかのディレクトリ」）。 */
export type RoomGroup = (
  | { readonly kind: "repository"; readonly repository: RoomRepository }
  | { readonly kind: "other" }
) & {
  readonly rooms: readonly NumberedRoom[]
  readonly rowOnly: readonly RowOnlySlot[]
}

type SlotBucket = {
  readonly repository?: RoomRepository
  readonly rooms: readonly RunningSlot[]
  readonly rowOnly: readonly RowOnlySlot[]
}

/**
 * 行を `repository.path` ごとの群に束ねる。渡す並びに依らず、部屋のある群は群の中の最も小さいポートの順、
 * 部屋の無い群はそのあとに最も小さい子の番号の順で、`other` は最後。群の中の部屋はポートの順、起動中・失敗の行は子の番号の順。
 * 番号は部屋だけに、この木を前から辿った順に 1 から振る。行の無い群は作らない。
 */
export function groupRooms(slots: readonly RoomSlot[]): readonly RoomGroup[] {
  const rooms = slots
    .filter((slot): slot is RunningSlot => slot.kind === "running")
    .toSorted((a, b) => a.room.port - b.room.port)
  const rowOnly = slots
    .filter((slot): slot is RowOnlySlot => slot.kind !== "running")
    .toSorted((a, b) => a.index - b.index)
  const repositories = uniqueBy(
    [...rooms.map(({ room }) => room.repository), ...rowOnly.map((slot) => slot.repository)].filter(
      (repository): repository is RoomRepository => repository !== undefined,
    ),
    (repository) => repository.path,
  )
  const buckets: readonly SlotBucket[] = [
    ...repositories.map((repository) => ({
      repository,
      rooms: rooms.filter(({ room }) => room.repository?.path === repository.path),
      rowOnly: rowOnly.filter((slot) => slot.repository?.path === repository.path),
    })),
    {
      rooms: rooms.filter(({ room }) => room.repository === undefined),
      rowOnly: rowOnly.filter((slot) => slot.repository === undefined),
    },
  ].filter((bucket) => bucket.rooms.length + bucket.rowOnly.length > 0)
  const ordered = buckets.flatMap((bucket) => bucket.rooms)
  return buckets.map((bucket) => {
    const numbered = bucket.rooms.map((slot) => ({
      number: ordered.indexOf(slot) + 1,
      room: slot.room,
      owner: slot.owner,
    }))
    return bucket.repository === undefined
      ? { kind: "other", rooms: numbered, rowOnly: bucket.rowOnly }
      : {
          kind: "repository",
          repository: bucket.repository,
          rooms: numbered,
          rowOnly: bucket.rowOnly,
        }
  })
}

/** 群の木を前から辿った、番号の順の部屋の並び。 */
export function roomsInNumberOrder(groups: readonly RoomGroup[]): readonly NumberedRoom[] {
  return groups.flatMap((group) => group.rooms)
}
