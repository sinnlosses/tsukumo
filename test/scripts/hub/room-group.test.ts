import { describe, expect, test } from "vitest"

import type { Room, RoomRepository } from "../../../scripts/hub/room-grid.ts"
import { groupRooms, roomsInNumberOrder } from "../../../scripts/hub/room-group.ts"

const ALPHA = { name: "架空のリポジトリA", path: "~/架空/alpha" } satisfies RoomRepository
const BETA = { name: "架空のリポジトリB", path: "/架空/beta" } satisfies RoomRepository

function room(port: number, repository?: RoomRepository): Room {
  return {
    port,
    name: `架空の間 ${String(port)}`,
    url: `http://127.0.0.1:${String(port)}/`,
    ...(repository === undefined ? {} : { repository }),
  }
}

const ROOMS = [room(7330, ALPHA), room(7327, BETA), room(7328), room(7331, BETA), room(7329, ALPHA)]

describe("groupRooms", () => {
  test("群は群の中の最も小さいポートの順で「ほかのディレクトリ」が最後、群の中はポートの順、番号はその並びの順", () => {
    const groups = groupRooms(ROOMS)

    expect(
      groups.map((group) => ({
        kind: group.kind,
        repository: group.kind === "repository" ? group.repository : undefined,
        rooms: group.rooms.map(({ number, room: { port } }) => [number, port]),
      })),
    ).toEqual([
      {
        kind: "repository",
        repository: BETA,
        rooms: [
          [1, 7327],
          [2, 7331],
        ],
      },
      {
        kind: "repository",
        repository: ALPHA,
        rooms: [
          [3, 7329],
          [4, 7330],
        ],
      },
      { kind: "other", repository: undefined, rooms: [[5, 7328]] },
    ])
  })

  test("渡す並びを入れ替えても同じ群と番号になる", () => {
    expect(groupRooms(ROOMS.toReversed())).toEqual(groupRooms(ROOMS))
  })

  test("git の外の部屋が無ければ「ほかのディレクトリ」の群を作らない", () => {
    expect(groupRooms([room(7327, ALPHA)]).map((group) => group.kind)).toEqual(["repository"])
  })

  test("0件なら群も無い", () => {
    expect(groupRooms([])).toEqual([])
  })
})

describe("roomsInNumberOrder", () => {
  test("群の木を前から辿り、番号の順に並べる", () => {
    const ordered = roomsInNumberOrder(groupRooms(ROOMS))

    expect(ordered.map(({ number, room: { port } }) => [number, port])).toEqual([
      [1, 7327],
      [2, 7331],
      [3, 7329],
      [4, 7330],
      [5, 7328],
    ])
  })
})
