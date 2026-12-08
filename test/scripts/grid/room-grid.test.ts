// 純粋関数（部屋の絞り込み・要求の振り分け・HTML の組み立て）を検証する。所在のファイル / ホスト / git は
// 一切読まない（それは別の入口の道具の役目）。

import { describe, expect, test } from "vitest"

import {
  buildRoomGridHtml,
  type GridChild,
  type Room,
  roomGridLeavePath,
  roomGridPath,
  roomLocations,
  routeRoomGridRequest,
} from "../../../scripts/grid/room-grid.ts"
import { ROOM_STATUS_MARKS } from "../../../src/browser/components/page/conversation/domain/room-status.ts"
import {
  GRID_KEY_MESSAGE_KIND,
  GRID_ROOM_READY_MESSAGE_KIND,
  GRID_ROOM_STATUS_MESSAGE_KIND,
  GRID_TOGGLE_MESSAGE_KIND,
} from "../../../src/browser/lib/grid-key.ts"
import type { InstanceLocation } from "../../../src/server/view-server/adapter/instance-location-file.ts"

const FAKE_TOKEN_A = "fake0000aaaa1111bbbb2222cccc3333"
const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"
const PAGE = {
  reloadHref: roomGridPath(FAKE_GRID_KEY),
  leaveHref: roomGridLeavePath(FAKE_GRID_KEY, 3),
}
const ROOM_GRID_PATH = "/room-grid"
const ROOM_GRID_LEAVE_PATH = "/room-grid/leave"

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

describe("buildRoomGridHtml", () => {
  function room(overrides: Partial<Room> = {}): Room {
    return {
      port: 7327,
      name: "空色の間",
      url: `http://127.0.0.1:7327/?t=${FAKE_TOKEN_A}`,
      worktree: "tsukumo-6",
      branch: "tsukumo-6",
      ...overrides,
    }
  }

  test("見出しに部屋の名前が出る", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    expect(html).toContain("空色の間")
  })

  test("iframe の src に部屋の URL（トークン込み）を載せる", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    expect(html).toContain(`src="http://127.0.0.1:7327/?t=${FAKE_TOKEN_A}"`)
  })

  test("worktree・branch が無い部屋も、その欄を空けるだけで出る", () => {
    const html = buildRoomGridHtml([room({ worktree: undefined, branch: undefined })], PAGE)
    expect(html).toContain("空色の間")
    expect(html).toContain("7327")
  })

  test("HTML の属性値はエスケープされる（部屋の名前に引用符・山括弧を含めても壊れない）", () => {
    const html = buildRoomGridHtml(
      [room({ worktree: `"><script>alert(1)</script>`, branch: "a&b" })],
      PAGE,
    )
    expect(html).not.toContain("<script>alert(1)</script>")
    expect(html).toContain("&lt;script&gt;")
    expect(html).toContain("a&amp;b")
  })

  test("<script> は1つで、鍵と読み込みの番号入りの別れの合図の URL と、部屋から渡るキーと知らせの受け口が入る", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1])

    expect(scripts).toHaveLength(1)
    expect(scripts[0]).toContain(
      JSON.stringify(`${ROOM_GRID_LEAVE_PATH}?t=${FAKE_GRID_KEY}&load=3`),
    )
    expect(scripts[0]).toContain("sendBeacon")
    expect(scripts[0]).toContain(JSON.stringify(GRID_KEY_MESSAGE_KIND))
    expect(scripts[0]).toContain(JSON.stringify(GRID_TOGGLE_MESSAGE_KIND))
    expect(scripts[0]).toContain(JSON.stringify(GRID_ROOM_READY_MESSAGE_KIND))
  })

  test("部屋に並びの順の番号を振り、コントローラーに格子と番号の札を並べる", () => {
    const html = buildRoomGridHtml(
      [room(), room({ port: 7328, name: "若草の間", url: "http://127.0.0.1:7328/" })],
      PAGE,
    )
    const pads = [...html.matchAll(/<label class="grid-pad" for="([^"]+)"[^>]*>([^<]+)<\/label>/g)]

    expect(pads.map((pad) => [pad[1], pad[2]])).toEqual([
      ["room-focus-none", "格子"],
      ["room-focus-7327", "1"],
      ["room-focus-7328", "2"],
    ])
    expect(html).toContain(
      `<span class="room-number">2</span><span class="room-status" hidden></span><label class="room-title" for="room-focus-7328">`,
    )
  })

  test("部屋から渡る状態の語の受け口と記号と字の表が入り、各マスの頭の番号の後ろに語の置き場（初めは隠す）が入る", () => {
    const html = buildRoomGridHtml(
      [room(), room({ port: 7328, name: "若草の間", url: "http://127.0.0.1:7328/" })],
      PAGE,
    )
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ""
    const heads = [...html.matchAll(/<h2><span class="room-number">(\d+)<\/span>(<span[^>]*>)/g)]

    expect(script).toContain(JSON.stringify(GRID_ROOM_STATUS_MESSAGE_KIND))
    expect(script).toContain(JSON.stringify(ROOM_STATUS_MARKS))
    expect(heads.map((head) => [head[1], head[2]])).toEqual([
      ["1", `<span class="room-status" hidden>`],
      ["2", `<span class="room-status" hidden>`],
    ])
  })

  test("部屋が0件でも壊れず、並べる部屋が無いことを出す", () => {
    const html = buildRoomGridHtml([], PAGE)
    expect(html).toContain("<title>")
    expect(html).toContain("並べる部屋が無い")
  })

  test("再読み込みは同じ格子の URL（鍵込み）へのリンクで、JS を使わない", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    expect(html).toContain(`<a class="room-grid-reload" href="${PAGE.reloadHref}">`)
  })

  test("拡大の選択は再読み込みのあとに持ち越さない（ブラウザにフォームの状態を戻させない）", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const radios = html.match(/<input [^>]*type="radio"[^>]*>/g) ?? []
    expect(radios.length).toBe(2)
    expect(radios.every((radio) => radio.includes(`autocomplete="off"`))).toBe(true)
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
  ])("%s（%s %s）は %s の判定を返す", (_name, method, path, expected) => {
    expect(routeRoomGridRequest(method, path, FAKE_GRID_KEY)).toEqual({ kind: expected })
  })
})
