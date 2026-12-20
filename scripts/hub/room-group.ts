// 部屋をリポジトリの群に束ね、番号を振る。外の世界に触らない。
// 番号の決め方はここだけが持ち、サイドバーの行・格子のマス・端末の一覧はどれもこの並びから番号を取る。

import { uniqueBy } from "remeda"

import type { Room, RoomRepository } from "./room-grid.ts"

export type NumberedRoom = {
  readonly number: number
  readonly room: Room
}

/** `other` は git の外の部屋の群（「ほかのディレクトリ」）。 */
export type RoomGroup =
  | {
      readonly kind: "repository"
      readonly repository: RoomRepository
      readonly rooms: readonly NumberedRoom[]
    }
  | { readonly kind: "other"; readonly rooms: readonly NumberedRoom[] }

type RoomBucket = {
  readonly repository?: RoomRepository
  readonly rooms: readonly Room[]
}

/**
 * 部屋を `repository.path` ごとの群に束ねる。渡す並びに依らず、群は群の中の最も小さいポートの順で `other` は最後、
 * 群の中はポートの順。番号はこの木を前から辿った順に 1 から振る。部屋の無い群は作らない。
 */
export function groupRooms(rooms: readonly Room[]): readonly RoomGroup[] {
  const byPort = rooms.toSorted((a, b) => a.port - b.port)
  const repositories = uniqueBy(
    byPort.flatMap((room) => (room.repository === undefined ? [] : [room.repository])),
    (repository) => repository.path,
  )
  const buckets: readonly RoomBucket[] = [
    ...repositories.map((repository) => ({
      repository,
      rooms: byPort.filter((room) => room.repository?.path === repository.path),
    })),
    { rooms: byPort.filter((room) => room.repository === undefined) },
  ].filter((bucket) => bucket.rooms.length > 0)
  const ordered = buckets.flatMap((bucket) => bucket.rooms)
  return buckets.map((bucket) => {
    const numbered = bucket.rooms.map((room) => ({ number: ordered.indexOf(room) + 1, room }))
    return bucket.repository === undefined
      ? { kind: "other", rooms: numbered }
      : { kind: "repository", repository: bucket.repository, rooms: numbered }
  })
}

/** 群の木を前から辿った、番号の順の部屋の並び。 */
export function roomsInNumberOrder(groups: readonly RoomGroup[]): readonly NumberedRoom[] {
  return groups.flatMap((group) => group.rooms)
}
