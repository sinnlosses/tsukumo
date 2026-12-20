// 純粋関数（部屋の絞り込み・要求の振り分けと口の守り・部屋のタブへの移動の可否と答え）を検証する。所在のファイル / ホスト / git は
// 一切読まない（それは別の入口の道具の役目）。

import { describe, expect, test } from "vitest"

import {
  type GridChild,
  PORT_QUERY_NAME,
  roomBringToFrontOf,
  roomBringToFrontReply,
  roomGridBringToFrontPath,
  roomGridPath,
  roomGridReopenPath,
  roomGridStopAllPath,
  roomLocations,
  routeRoomGridRequest,
} from "../../../scripts/hub/room-grid.ts"
import type { BringViewToFrontResult } from "../../../src/server/host/core/host.ts"
import type { InstanceLocation } from "../../../src/server/view-server/adapter/instance-location-file.ts"

const FAKE_TOKEN_A = "fake0000aaaa1111bbbb2222cccc3333"
const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"
const HUB_ORIGIN = "http://127.0.0.1:51234"
const ROOM_ORIGIN = "http://127.0.0.1:7327"
const ROOM_GRID_PATH = "/room-grid"
const ROOM_GRID_BRING_TO_FRONT_PATH = "/room-grid/bring-to-front"
const ROOM_GRID_REOPEN_PATH = "/room-grid/reopen"

function location(
  port: number,
  pid: number,
  ppid?: number,
  driver?: InstanceLocation["driver"],
): InstanceLocation {
  return {
    pid,
    port,
    url: `http://127.0.0.1:${String(port)}/?t=架空のトークン`,
    cwd: "/架空/作業場",
    head: undefined,
    ppid,
    driver,
  }
}

function child(index: number, pid: number): GridChild {
  return { index, pid, logPath: `/架空/hub-log/${String(index)}.log` }
}

describe("roomLocations", () => {
  test("running は生きている所在を全部、ポートの昇順で返す", () => {
    const live = [location(7329, 300), location(7327, 100, 1), location(7328, 200)]

    expect(roomLocations({ kind: "running" }, live).map((found) => found.port)).toEqual([
      7327, 7328, 7329,
    ])
  })

  test("running は疑似セッションの所在を落とし、ドライバを書かない古い所在は残す", () => {
    const live = [
      location(7327, 100, undefined, "sdk"),
      location(7328, 200, undefined, "fake"),
      location(7329, 300),
    ]

    expect(roomLocations({ kind: "running" }, live).map((found) => found.port)).toEqual([
      7327, 7329,
    ])
  })

  test("spawned は pid が子のものと、ppid が子のもの（孫が書いた所在）を拾い、ほかは落とす", () => {
    const live = [
      location(7330, 400, 41),
      location(7327, 101, 1),
      location(7328, 900, 102),
      location(7329, 500),
    ]

    const picked = roomLocations(
      { kind: "spawned", children: [child(1, 101), child(2, 102)] },
      live,
    )

    expect(picked.map((found) => found.port)).toEqual([7327, 7328])
  })

  test("spawned の子が空なら何も拾わない", () => {
    expect(roomLocations({ kind: "spawned", children: [] }, [location(7327, 100)])).toEqual([])
  })
})

describe("routeRoomGridRequest", () => {
  function route(
    method: string,
    url: string,
    origin?: string,
  ): ReturnType<typeof routeRoomGridRequest> {
    return routeRoomGridRequest(
      { method, url, ...(origin === undefined ? {} : { origin }) },
      { key: FAKE_GRID_KEY, origin: HUB_ORIGIN },
    )
  }

  test("格子のパスへの GET で、鍵が合えば格子を返す", () => {
    expect(route("GET", roomGridPath(FAKE_GRID_KEY))).toEqual({ kind: "grid" })
  })

  test("部屋のタブへの移動の POST で、鍵が合いハブのページから来れば部屋の port を読む", () => {
    const path = `${roomGridBringToFrontPath(FAKE_GRID_KEY)}&${PORT_QUERY_NAME}=7328`

    expect(route("POST", path, HUB_ORIGIN)).toEqual({ kind: "bring-to-front", port: 7328 })
  })

  test("打ち直しの POST で、鍵が合い Origin が無ければ打ち直しを返す", () => {
    expect(route("POST", roomGridReopenPath(FAKE_GRID_KEY))).toEqual({ kind: "reopen" })
  })

  test.each([
    ["鍵が無い", "GET", ROOM_GRID_PATH, undefined, "forbidden"],
    ["鍵が違う", "GET", roomGridPath(FAKE_TOKEN_A), undefined, "forbidden"],
    ["鍵が空", "GET", `${ROOM_GRID_PATH}?t=`, undefined, "forbidden"],
    ["格子のパス以外（鍵は合っている）", "GET", `/?t=${FAKE_GRID_KEY}`, undefined, "not-found"],
    ["格子のパスへの POST", "POST", roomGridPath(FAKE_GRID_KEY), HUB_ORIGIN, "not-found"],
    [
      "消した別れの合図のパスへの POST（鍵は合っている）",
      "POST",
      `/room-grid/leave?t=${FAKE_GRID_KEY}&load=1&hidden=0`,
      HUB_ORIGIN,
      "not-found",
    ],
    [
      "移動の鍵が違う",
      "POST",
      `${roomGridBringToFrontPath(FAKE_TOKEN_A)}&port=7327`,
      HUB_ORIGIN,
      "forbidden",
    ],
    [
      "移動の鍵が違い、port も読めない",
      "POST",
      `${ROOM_GRID_BRING_TO_FRONT_PATH}?t=${FAKE_TOKEN_A}&port=x`,
      HUB_ORIGIN,
      "forbidden",
    ],
    [
      "移動の Origin が無い",
      "POST",
      `${roomGridBringToFrontPath(FAKE_GRID_KEY)}&port=7327`,
      undefined,
      "forbidden",
    ],
    [
      "移動の Origin が部屋のオリジン",
      "POST",
      `${roomGridBringToFrontPath(FAKE_GRID_KEY)}&port=7327`,
      ROOM_ORIGIN,
      "forbidden",
    ],
    [
      "移動の Origin が部屋のオリジンで、port も読めない",
      "POST",
      `${roomGridBringToFrontPath(FAKE_GRID_KEY)}&port=x`,
      ROOM_ORIGIN,
      "forbidden",
    ],
    [
      "移動の port が無い",
      "POST",
      roomGridBringToFrontPath(FAKE_GRID_KEY),
      HUB_ORIGIN,
      "not-found",
    ],
    [
      "移動の port が 0",
      "POST",
      `${roomGridBringToFrontPath(FAKE_GRID_KEY)}&port=0`,
      HUB_ORIGIN,
      "not-found",
    ],
    [
      "移動の port が数でない",
      "POST",
      `${roomGridBringToFrontPath(FAKE_GRID_KEY)}&port=x`,
      HUB_ORIGIN,
      "not-found",
    ],
    [
      "移動への GET",
      "GET",
      `${roomGridBringToFrontPath(FAKE_GRID_KEY)}&port=7327`,
      undefined,
      "not-found",
    ],
    ["打ち直しの鍵が無い", "POST", ROOM_GRID_REOPEN_PATH, undefined, "forbidden"],
    ["打ち直しの鍵が違う", "POST", roomGridReopenPath(FAKE_TOKEN_A), undefined, "forbidden"],
    [
      "打ち直しの Origin がハブのオリジン",
      "POST",
      roomGridReopenPath(FAKE_GRID_KEY),
      HUB_ORIGIN,
      "forbidden",
    ],
    [
      "打ち直しの Origin が部屋のオリジン",
      "POST",
      roomGridReopenPath(FAKE_GRID_KEY),
      ROOM_ORIGIN,
      "forbidden",
    ],
    [
      "打ち直しの Origin が null の字",
      "POST",
      roomGridReopenPath(FAKE_GRID_KEY),
      "null",
      "forbidden",
    ],
    ["打ち直しへの GET", "GET", roomGridReopenPath(FAKE_GRID_KEY), undefined, "not-found"],
    [
      "全部止めての Origin がハブのオリジン",
      "POST",
      roomGridStopAllPath(FAKE_GRID_KEY),
      HUB_ORIGIN,
      "stop-all",
    ],
    [
      "全部止めての Origin が部屋のオリジン",
      "POST",
      roomGridStopAllPath(FAKE_GRID_KEY),
      ROOM_ORIGIN,
      "forbidden",
    ],
    [
      "全部止めての Origin が無い",
      "POST",
      roomGridStopAllPath(FAKE_GRID_KEY),
      undefined,
      "forbidden",
    ],
    ["全部止めての鍵が無い", "POST", "/room-grid/stop-all", HUB_ORIGIN, "forbidden"],
    ["全部止めてへの GET", "GET", roomGridStopAllPath(FAKE_GRID_KEY), undefined, "not-found"],
  ])("%s（%s %s・Origin %s）は %s の判定を返す", (_name, method, path, origin, expected) => {
    expect(route(method, path, origin)).toEqual({ kind: expected })
  })
})

describe("roomBringToFrontOf", () => {
  function bringViewToFront(): Promise<BringViewToFrontResult> {
    return Promise.resolve({ kind: "ok" })
  }

  test("spawned の格子では、ホストが操作を持っていても無い", () => {
    expect(
      roomBringToFrontOf({ kind: "spawned", children: [child(1, 101)] }, { bringViewToFront }),
    ).toBeUndefined()
  })

  test("running の格子でも、操作を持たないホストでは無い", () => {
    expect(roomBringToFrontOf({ kind: "running" }, {})).toBeUndefined()
  })

  test("running の格子で、ホストが操作を持っていればその操作", () => {
    expect(roomBringToFrontOf({ kind: "running" }, { bringViewToFront })).toBe(bringViewToFront)
  })
})

describe("roomBringToFrontReply", () => {
  test.each([
    [{ kind: "ok" }, 200, "前に出した"],
    [{ kind: "missing" }, 404, "タブが見つからない"],
    [{ kind: "room-missing" }, 404, "部屋が見つからない（再読み込みで並べ直す）"],
    [
      { kind: "failed", reason: "cmux コマンドが見つからない" },
      502,
      "タブへ移れなかった: cmux コマンドが見つからない",
    ],
  ] as const)("%o は状態コード %i と本文「%s」", (outcome, status, body) => {
    expect(roomBringToFrontReply(outcome)).toEqual({ status, body })
  })
})
