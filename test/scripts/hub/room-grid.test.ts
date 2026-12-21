// 純粋関数（要求の振り分けと口の守り・部屋のタブへの移動の答え）を検証する。所在のファイル / ホスト / git は
// 一切読まない（それは別の入口の道具の役目）。

import { describe, expect, test } from "vitest"

import {
  hubRoutePath,
  roomBringToFrontReply,
  roomGridBringToFrontPath,
  roomGridPath,
  roomGridReopenPath,
  roomGridStopAllPath,
  routeRoomGridRequest,
} from "../../../scripts/hub/room-grid.ts"
import {
  CHILD_QUERY_NAME,
  PORT_QUERY_NAME,
} from "../../../src/browser/components/page/hub/domain/hub-route.ts"

const FAKE_TOKEN_A = "fake0000aaaa1111bbbb2222cccc3333"
const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"
const HUB_ORIGIN = "http://127.0.0.1:51234"
const ROOM_ORIGIN = "http://127.0.0.1:7327"
const ROOM_GRID_PATH = "/room-grid"
const ROOM_GRID_BRING_TO_FRONT_PATH = "/room-grid/bring-to-front"
const ROOM_GRID_REOPEN_PATH = "/room-grid/reopen"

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
    [
      "追加の Origin がハブのオリジン",
      "POST",
      hubRoutePath("add-room", FAKE_GRID_KEY),
      HUB_ORIGIN,
      "add-room",
    ],
    ["追加の鍵が違う", "POST", hubRoutePath("add-room", FAKE_TOKEN_A), HUB_ORIGIN, "forbidden"],
    [
      "追加の Origin が部屋のオリジン",
      "POST",
      hubRoutePath("add-room", FAKE_GRID_KEY),
      ROOM_ORIGIN,
      "forbidden",
    ],
    [
      "追加の Origin が無い",
      "POST",
      hubRoutePath("add-room", FAKE_GRID_KEY),
      undefined,
      "forbidden",
    ],
    [
      "作業ツリーの作成の Origin がハブのオリジン",
      "POST",
      hubRoutePath("create-worktree", FAKE_GRID_KEY),
      HUB_ORIGIN,
      "create-worktree",
    ],
    [
      "作業ツリーの作成の Origin が部屋のオリジン",
      "POST",
      hubRoutePath("create-worktree", FAKE_GRID_KEY),
      ROOM_ORIGIN,
      "forbidden",
    ],
    [
      "作業ツリーの作成の Origin が無い",
      "POST",
      hubRoutePath("create-worktree", FAKE_GRID_KEY),
      undefined,
      "forbidden",
    ],
    [
      "作業ツリーの作成の鍵が違う",
      "POST",
      hubRoutePath("create-worktree", FAKE_TOKEN_A),
      HUB_ORIGIN,
      "forbidden",
    ],
    [
      "停止の Origin が部屋のオリジン",
      "POST",
      `${hubRoutePath("stop-room", FAKE_GRID_KEY)}&${CHILD_QUERY_NAME}=1`,
      ROOM_ORIGIN,
      "forbidden",
    ],
    [
      "起こし直しの Origin が無い",
      "POST",
      `${hubRoutePath("restart-room", FAKE_GRID_KEY)}&${CHILD_QUERY_NAME}=1`,
      undefined,
      "forbidden",
    ],
    [
      "ログの鍵が違い、子の番号も読めない",
      "POST",
      `${hubRoutePath("open-room-log", FAKE_TOKEN_A)}&${CHILD_QUERY_NAME}=x`,
      HUB_ORIGIN,
      "forbidden",
    ],
    [
      "停止の子の番号が無い",
      "POST",
      hubRoutePath("stop-room", FAKE_GRID_KEY),
      HUB_ORIGIN,
      "not-found",
    ],
    [
      "起こし直しの子の番号が 0",
      "POST",
      `${hubRoutePath("restart-room", FAKE_GRID_KEY)}&${CHILD_QUERY_NAME}=0`,
      HUB_ORIGIN,
      "not-found",
    ],
    ["版の鍵が合う GET", "GET", hubRoutePath("revision", FAKE_GRID_KEY), undefined, "revision"],
    ["版の鍵が違う", "GET", hubRoutePath("revision", FAKE_TOKEN_A), undefined, "forbidden"],
    ["版への POST", "POST", hubRoutePath("revision", FAKE_GRID_KEY), HUB_ORIGIN, "not-found"],
    [
      "作業ツリーの様子の鍵が合う GET",
      "GET",
      hubRoutePath("worktree-states", FAKE_GRID_KEY),
      undefined,
      "worktree-states",
    ],
    [
      "作業ツリーの様子の鍵が違う",
      "GET",
      hubRoutePath("worktree-states", FAKE_TOKEN_A),
      undefined,
      "forbidden",
    ],
  ])("%s（%s %s・Origin %s）は %s の判定を返す", (_name, method, path, origin, expected) => {
    expect(route(method, path, origin)).toEqual({ kind: expected })
  })

  test.each(["stop-room", "restart-room", "open-room-log"] as const)(
    "%s は、鍵が合いハブのページから来れば子の番号を読む",
    (kind) => {
      const path = `${hubRoutePath(kind, FAKE_GRID_KEY)}&${CHILD_QUERY_NAME}=3`

      expect(route("POST", path, HUB_ORIGIN)).toEqual({ kind, child: 3 })
    },
  )

  test.each(
    (["inspect-worktree", "remove-worktree"] as const).flatMap((kind) => [
      [kind, "Origin がハブのオリジン", kind, FAKE_GRID_KEY, HUB_ORIGIN],
      [kind, "Origin が部屋のオリジン", "forbidden", FAKE_GRID_KEY, ROOM_ORIGIN],
      [kind, "Origin が無い", "forbidden", FAKE_GRID_KEY, undefined],
      [kind, "鍵が違う", "forbidden", FAKE_TOKEN_A, HUB_ORIGIN],
    ]),
  )("%s の口の%sなら %s", (kind, _name, expected, key, origin) => {
    expect(route("POST", hubRoutePath(kind, key), origin)).toEqual({ kind: expected })
  })

  test.each([
    ["grid-next", FAKE_GRID_KEY, "grid-next"],
    ["grid-next", FAKE_TOKEN_A, "forbidden"],
    ["snapshot", FAKE_GRID_KEY, "snapshot"],
    ["snapshot", FAKE_TOKEN_A, "forbidden"],
  ] as const)("%s の口の GET は鍵 %s なら %s", (kind, key, expected) => {
    expect(route("GET", hubRoutePath(kind, key))).toEqual({ kind: expected })
  })

  test("組み立て物の口は鍵も Origin も無い GET で、接頭辞の後ろの名前を返す", () => {
    expect(route("GET", "/room-grid/assets/hub.js", ROOM_ORIGIN)).toEqual({
      kind: "asset",
      name: "hub.js",
    })
  })

  test.each([
    ["名前が空", "GET", "/room-grid/assets/"],
    ["2段の名前", "GET", "/room-grid/assets/nested/hub.js"],
    ["POST", "POST", "/room-grid/assets/hub.js"],
  ])("組み立て物の口の%sは not-found", (_name, method, url) => {
    expect(route(method, url)).toEqual({ kind: "not-found" })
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
