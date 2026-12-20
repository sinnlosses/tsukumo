import { describe, expect, test } from "vitest"

import type { RoomRepository } from "../../../scripts/hub/room-grid.ts"
import {
  groupRooms,
  groupRows,
  type RepositoryWorktrees,
  roomsInNumberOrder,
} from "../../../scripts/hub/room-group.ts"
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

describe("作業ツリーの並び", () => {
  const worktrees: RepositoryWorktrees = {
    repository: ALPHA,
    worktrees: [
      { path: "/架空/本体", branch: "main", cwds: [] },
      { path: "/架空/作業-1", branch: "作業-1", cwds: ["/架空/作業場-7330"] },
      { path: "/架空/作業-2", cwds: [] },
      { path: "/架空/作業-3", cwds: ["/架空/作業ツリー-4"] },
    ],
  }
  const slots = [room(7330, ALPHA), room(7331, ALPHA), rowOnly("failed", 4, ALPHA)]

  function rowShape(): unknown {
    const [group] = groupRooms(slots, [worktrees])
    return group === undefined
      ? []
      : groupRows(group).map((row) => {
          switch (row.kind) {
            case "room":
              return ["room", row.numbered.number, row.worktreePath]
            case "row-only":
              return ["row-only", row.slot.index, row.worktreePath]
            case "roomless":
              return ["roomless", row.worktree.path]
            case "lane":
              return ["lane", row.worktree.path]
          }
        })
  }

  test("行は git worktree list の順に作業ツリーごとに並べ、行の無い作業ツリーは部屋の無い行にし、どこにも当たらない行は最後に置く", () => {
    expect(rowShape()).toEqual([
      ["roomless", "/架空/本体"],
      ["room", 1, "/架空/作業-1"],
      ["roomless", "/架空/作業-2"],
      ["row-only", 4, "/架空/作業-3"],
      ["room", 2, undefined],
    ])
  })

  test("レーンの作業ツリーは lane の行になり、部屋があればその行が続く", () => {
    const withLanes: RepositoryWorktrees = {
      repository: ALPHA,
      worktrees: [
        { path: "/架空/本体", cwds: [] },
        {
          path: "/架空/作業-1",
          cwds: ["/架空/作業場-7330"],
          lane: { task: "架空甲", state: "ACTIVE" },
        },
        { path: "/架空/作業-2", cwds: [], lane: { task: "架空乙", state: "LEFTOVER" } },
      ],
    }
    const [group] = groupRooms([room(7330, ALPHA)], [withLanes])
    const kinds = group === undefined ? [] : groupRows(group).map((row) => row.kind)

    expect(kinds).toEqual(["roomless", "lane", "room", "lane"])
  })

  test("部屋の番号は行の並びで振り、ポートが後の部屋が先の作業ツリーにあれば先に番号を取る", () => {
    const later: RepositoryWorktrees = {
      repository: ALPHA,
      worktrees: [
        { path: "/架空/本体", cwds: [] },
        { path: "/架空/作業-2", cwds: ["/架空/作業場-7331"] },
        { path: "/架空/作業-5", cwds: ["/架空/作業場-7330"] },
      ],
    }
    const [group] = groupRooms([room(7330, ALPHA), room(7331, ALPHA)], [later])
    const rows = group === undefined ? [] : groupRows(group)

    expect(
      rows.flatMap((row) =>
        row.kind === "room" ? [[row.numbered.number, row.numbered.room.port]] : [],
      ),
    ).toEqual([
      [1, 7331],
      [2, 7330],
    ])
    expect(
      roomsInNumberOrder(group === undefined ? [] : [group]).map(({ number }) => number),
    ).toEqual([1, 2])
  })

  test("部屋の番号は部屋の無い作業ツリーに取られない", () => {
    expect(roomsInNumberOrder(groupRooms(slots, [worktrees])).map(({ number }) => number)).toEqual([
      1, 2,
    ])
  })

  test("部屋が1つも無いリポジトリも、作業ツリーを渡せば群に出る", () => {
    const groups = groupRooms([], [worktrees])
    expect(groups.map((group) => group.kind)).toEqual(["repository"])
    expect(groups[0]?.rooms).toEqual([])
  })
})
