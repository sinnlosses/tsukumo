// 純粋関数（部屋の絞り込み・要求の振り分け・部屋のタブへの移動の可否と答え）を検証する。所在のファイル / ホスト / git は
// 一切読まない（それは別の入口の道具の役目）。

import { describe, expect, test } from "vitest"

import {
  type GridChild,
  PORT_QUERY_NAME,
  roomBringToFrontOf,
  roomBringToFrontReply,
  roomGridBringToFrontPath,
  roomGridLeavePath,
  roomGridPath,
  roomLocations,
  routeRoomGridRequest,
} from "../../../scripts/grid/room-grid.ts"
import type { BringViewToFrontResult } from "../../../src/server/host/core/host.ts"
import type { InstanceLocation } from "../../../src/server/view-server/adapter/instance-location-file.ts"

const FAKE_TOKEN_A = "fake0000aaaa1111bbbb2222cccc3333"
const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"
const ROOM_GRID_PATH = "/room-grid"
const ROOM_GRID_LEAVE_PATH = "/room-grid/leave"
const ROOM_GRID_BRING_TO_FRONT_PATH = "/room-grid/bring-to-front"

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
  return { index, pid, logPath: `/架空/grid-log/${String(index)}.log` }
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
  test("格子のパスへの GET で、鍵が合えば格子を返す", () => {
    expect(routeRoomGridRequest("GET", roomGridPath(FAKE_GRID_KEY), FAKE_GRID_KEY)).toEqual({
      kind: "grid",
    })
  })

  test("別れの合図の POST で、鍵が合えば読み込みの番号と隠れていたミリ秒を読む", () => {
    const path = `${roomGridLeavePath(FAKE_GRID_KEY, 2)}&hidden=40`

    expect(routeRoomGridRequest("POST", path, FAKE_GRID_KEY)).toEqual({
      kind: "leave",
      load: 2,
      hiddenForMs: 40,
    })
  })

  test("部屋のタブへの移動の POST で、鍵が合えば部屋の port を読む", () => {
    const path = `${roomGridBringToFrontPath(FAKE_GRID_KEY)}&${PORT_QUERY_NAME}=7328`

    expect(routeRoomGridRequest("POST", path, FAKE_GRID_KEY)).toEqual({
      kind: "bring-to-front",
      port: 7328,
    })
  })

  test.each([
    ["鍵が無い", "GET", ROOM_GRID_PATH, "forbidden"],
    ["鍵が違う", "GET", roomGridPath(FAKE_TOKEN_A), "forbidden"],
    ["鍵が空", "GET", `${ROOM_GRID_PATH}?t=`, "forbidden"],
    ["格子のパス以外（鍵は合っている）", "GET", `/?t=${FAKE_GRID_KEY}`, "not-found"],
    ["格子のパスへの POST", "POST", roomGridPath(FAKE_GRID_KEY), "not-found"],
    ["別れの合図の鍵が違う", "POST", `${roomGridLeavePath(FAKE_TOKEN_A, 1)}&hidden=0`, "forbidden"],
    [
      "別れの合図の鍵が違い、番号も読めない",
      "POST",
      `${ROOM_GRID_LEAVE_PATH}?t=${FAKE_TOKEN_A}&load=x&hidden=0`,
      "forbidden",
    ],
    ["別れの合図への GET", "GET", `${roomGridLeavePath(FAKE_GRID_KEY, 1)}&hidden=0`, "not-found"],
    ["番号が無い", "POST", `${ROOM_GRID_LEAVE_PATH}?t=${FAKE_GRID_KEY}&hidden=0`, "not-found"],
    ["番号が 0", "POST", `${roomGridLeavePath(FAKE_GRID_KEY, 0)}&hidden=0`, "not-found"],
    [
      "番号が数でない",
      "POST",
      `${ROOM_GRID_LEAVE_PATH}?t=${FAKE_GRID_KEY}&load=x&hidden=0`,
      "not-found",
    ],
    ["隠れていたミリ秒が無い", "POST", roomGridLeavePath(FAKE_GRID_KEY, 1), "not-found"],
    [
      "隠れていたミリ秒が負",
      "POST",
      `${roomGridLeavePath(FAKE_GRID_KEY, 1)}&hidden=-1`,
      "not-found",
    ],
    [
      "隠れていたミリ秒が小数",
      "POST",
      `${roomGridLeavePath(FAKE_GRID_KEY, 1)}&hidden=1.5`,
      "not-found",
    ],
    ["移動の鍵が違う", "POST", `${roomGridBringToFrontPath(FAKE_TOKEN_A)}&port=7327`, "forbidden"],
    [
      "移動の鍵が違い、port も読めない",
      "POST",
      `${ROOM_GRID_BRING_TO_FRONT_PATH}?t=${FAKE_TOKEN_A}&port=x`,
      "forbidden",
    ],
    ["移動の port が無い", "POST", roomGridBringToFrontPath(FAKE_GRID_KEY), "not-found"],
    ["移動の port が 0", "POST", `${roomGridBringToFrontPath(FAKE_GRID_KEY)}&port=0`, "not-found"],
    [
      "移動の port が数でない",
      "POST",
      `${roomGridBringToFrontPath(FAKE_GRID_KEY)}&port=x`,
      "not-found",
    ],
    ["移動への GET", "GET", `${roomGridBringToFrontPath(FAKE_GRID_KEY)}&port=7327`, "not-found"],
  ])("%s（%s %s）は %s の判定を返す", (_name, method, path, expected) => {
    expect(routeRoomGridRequest(method, path, FAKE_GRID_KEY)).toEqual({ kind: expected })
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
