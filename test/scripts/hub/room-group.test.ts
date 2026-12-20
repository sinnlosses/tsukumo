import { describe, expect, test } from "vitest"

import type { RoomRepository } from "../../../scripts/hub/room-grid.ts"
import { groupRooms, roomsInNumberOrder } from "../../../scripts/hub/room-group.ts"
import type { RoomSlot, RowOnlySlot } from "../../../scripts/hub/room-slot.ts"

const ALPHA = { name: "架空のリポジトリA", path: "~/架空/alpha" } satisfies RoomRepository
const BETA = { name: "架空のリポジトリB", path: "/架空/beta" } satisfies RoomRepository
const GAMMA = { name: "架空のリポジトリC", path: "/架空/gamma" } satisfies RoomRepository

function room(port: number, repository?: RoomRepository): RoomSlot {
  return {
    kind: "running",
    room: {
      port,
      name: `架空の間 ${String(port)}`,
      url: `http://127.0.0.1:${String(port)}/`,
      cwd: `/架空/作業場-${String(port)}`,
      ...(repository === undefined ? {} : { repository }),
    },
    owner: { kind: "external" },
  }
}

function rowOnly(
  kind: RowOnlySlot["kind"],
  index: number,
  repository?: RoomRepository,
): RowOnlySlot {
  const place = {
    index,
    cwd: `/架空/作業ツリー-${String(index)}`,
    logPath: `/架空/hub-log/${String(index)}.log`,
    worktree: `作業ツリー-${String(index)}`,
    ...(repository === undefined ? {} : { repository }),
  }
  return kind === "starting"
    ? { ...place, kind, step: "room" }
    : { ...place, kind, reason: "exited" }
}

function shape(slots: readonly RoomSlot[]): unknown {
  return groupRooms(slots).map((group) => ({
    name: group.kind === "repository" ? group.repository.name : "ほか",
    rooms: group.rooms.map(({ number, room: { port } }) => [number, port]),
    rowOnly: group.rowOnly.map((slot) => [slot.kind, slot.index]),
  }))
}

const ROOMS = [room(7330, ALPHA), room(7327, BETA), room(7328), room(7331, BETA), room(7329, ALPHA)]

describe("groupRooms", () => {
  test("群は群の中の最も小さいポートの順で「ほかのディレクトリ」が最後、群の中はポートの順、番号はその並びの順", () => {
    expect(shape(ROOMS)).toEqual([
      {
        name: "架空のリポジトリB",
        rooms: [
          [1, 7327],
          [2, 7331],
        ],
        rowOnly: [],
      },
      {
        name: "架空のリポジトリA",
        rooms: [
          [3, 7329],
          [4, 7330],
        ],
        rowOnly: [],
      },
      { name: "ほか", rooms: [[5, 7328]], rowOnly: [] },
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

  test("起動中・失敗の行は番号を振らず、同じ群の部屋のあとに子の番号の順で並び、部屋の番号を動かさない", () => {
    const slots = [
      rowOnly("failed", 4, ALPHA),
      room(7328, ALPHA),
      rowOnly("starting", 2, ALPHA),
      room(7327, ALPHA),
      rowOnly("starting", 3),
    ]

    expect(shape(slots)).toEqual([
      {
        name: "架空のリポジトリA",
        rooms: [
          [1, 7327],
          [2, 7328],
        ],
        rowOnly: [
          ["starting", 2],
          ["failed", 4],
        ],
      },
      { name: "ほか", rooms: [], rowOnly: [["starting", 3]] },
    ])
  })

  test("部屋の無い群は、部屋のある群のあと・「ほかのディレクトリ」の前に、最も小さい子の番号の順で並ぶ", () => {
    const slots = [
      room(7329),
      rowOnly("failed", 5, GAMMA),
      rowOnly("starting", 2, BETA),
      room(7330, ALPHA),
    ]

    expect(shape(slots)).toEqual([
      { name: "架空のリポジトリA", rooms: [[1, 7330]], rowOnly: [] },
      { name: "架空のリポジトリB", rooms: [], rowOnly: [["starting", 2]] },
      { name: "架空のリポジトリC", rooms: [], rowOnly: [["failed", 5]] },
      { name: "ほか", rooms: [[2, 7329]], rowOnly: [] },
    ])
  })
})

describe("roomsInNumberOrder", () => {
  test("群の木を前から辿り、番号の順に部屋だけを並べる", () => {
    const ordered = roomsInNumberOrder(groupRooms([...ROOMS, rowOnly("starting", 1, ALPHA)]))

    expect(ordered.map(({ number, room: { port } }) => [number, port])).toEqual([
      [1, 7327],
      [2, 7331],
      [3, 7329],
      [4, 7330],
      [5, 7328],
    ])
  })
})
