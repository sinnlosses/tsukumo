// ハブのページの左のサイドバーの HTML を検証する。

import { describe, expect, test } from "vitest"

import { hubSidebarHtml } from "../../../scripts/hub/hub-sidebar.ts"
import {
  type Room,
  type RoomRepository,
  roomGridPath,
  roomGridStopAllPath,
} from "../../../scripts/hub/room-grid.ts"
import { groupRooms } from "../../../scripts/hub/room-group.ts"

const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"
const PAGE = {
  reloadHref: roomGridPath(FAKE_GRID_KEY),
  stopAll: { href: roomGridStopAllPath(FAKE_GRID_KEY), roomPorts: [] },
}
const ALPHA = { name: "架空のリポジトリA", path: "~/架空/alpha" } satisfies RoomRepository
const BETA = { name: "架空のリポジトリB", path: "/架空/beta" } satisfies RoomRepository

function room(port: number, repository?: RoomRepository): Room {
  return {
    port,
    name: `架空の間 ${String(port)}`,
    url: `http://127.0.0.1:${String(port)}/`,
    worktree: `架空の作業ツリー-${String(port)}`,
    ...(repository === undefined ? {} : { repository }),
  }
}

const ROOMS = [room(7327, BETA), room(7328), room(7329, ALPHA), room(7330, BETA)]

describe("hubSidebarHtml", () => {
  test("リポジトリの群ごとに見出し（名前とパス）と行を並べ、git の外の部屋は最後の「ほかのディレクトリ」の群に並べる", () => {
    const html = hubSidebarHtml(groupRooms(ROOMS), PAGE)
    const groups = [
      ...html.matchAll(
        /<section class="room-group"[^>]*>\n<h2 class="room-group-head">(.*?)<\/h2>([\s\S]*?)<\/section>/g,
      ),
    ].map((group) => ({
      head: group[1],
      rows: [
        ...(group[2] ?? "").matchAll(/data-port="(\d+)"[\s\S]*?<span class="room-number">(\d+)</g),
      ].map((row) => [row[1], row[2]]),
    }))

    expect(groups).toEqual([
      {
        head: `<span class="room-group-name">架空のリポジトリB</span><span class="room-group-path">/架空/beta</span>`,
        rows: [
          ["7327", "1"],
          ["7330", "2"],
        ],
      },
      {
        head: `<span class="room-group-name">架空のリポジトリA</span><span class="room-group-path">~/架空/alpha</span>`,
        rows: [["7329", "3"]],
      },
      {
        head: `<span class="room-group-name">ほかのディレクトリ</span>`,
        rows: [["7328", "4"]],
      },
    ])
  })

  test("行は port を持つ data-kind=room の器で、押して開く本体の中に隠れた状態の語と、空の顔・進行・セリフの置き場を持つ", () => {
    const html = hubSidebarHtml(groupRooms([room(7327, ALPHA)]), PAGE)
    const row = /<li class="sidebar-row"([^>]*)>([\s\S]*?)<\/li>/.exec(html)

    expect(row?.[1]).toBe(` data-kind="room" data-port="7327"`)
    expect(row?.[2]).toMatch(
      /^<button type="button" class="room-row" aria-pressed="false" title="[^"]*格子で 1・⌃⌥1で開く/,
    )
    expect(row?.[2]).toContain(`<span class="row-status" hidden></span>`)
    expect(row?.[2]).toContain(`<img class="row-face" alt="" hidden>`)
    expect(row?.[2]).toContain(`<span class="row-track"></span>`)
    expect(row?.[2]).toContain(
      `<span class="row-speaker"></span><span class="row-speech-text"></span>`,
    )
  })

  test("頭に名前と再読み込み（同じ格子の URL へのリンク）と格子｜一覧の切り替えを置く", () => {
    const html = hubSidebarHtml(groupRooms(ROOMS), PAGE)
    const head =
      /<div class="sidebar-head">([\s\S]*?)<div class="sidebar-body">/.exec(html)?.[1] ?? ""
    const switches = [
      ...head.matchAll(/<button type="button" data-view="(\w+)"[^>]*>([^<]+)<\/button>/g),
    ]

    expect(head).toContain("tsukumo-hub")
    expect(head).toContain(`<a class="room-grid-reload" href="${PAGE.reloadHref}">再読み込み</a>`)
    expect(switches.map((entry) => [entry[1], entry[2]])).toEqual([
      ["grid", "格子"],
      ["list", "一覧"],
    ])
  })

  test("下端に、起こした部屋と外の部屋の数と「全部止めて終わる」を置く", () => {
    const html = hubSidebarHtml(groupRooms(ROOMS), {
      ...PAGE,
      stopAll: { ...PAGE.stopAll, roomPorts: [7327, 7329, 7399] },
    })
    const foot = /<div class="sidebar-foot">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? ""

    expect(foot).toContain(`<span class="sidebar-count">起こした 2・外 2</span>`)
    expect(foot).toContain(`<button type="button" class="stop-hub">全部止めて終わる</button>`)
  })

  test("部屋が0件なら切り替えも行も出さず、下端と幅のつまみは出す", () => {
    const html = hubSidebarHtml(groupRooms([]), PAGE)

    expect(html).not.toContain(`class="grid-switch"`)
    expect(html).not.toContain(`class="sidebar-row"`)
    expect(html).toContain(`<span class="sidebar-count">起こした 0・外 0</span>`)
    expect(html).toContain(`<button type="button" class="stop-hub">全部止めて終わる</button>`)
    expect(html).toContain(`<div class="list-resizer"`)
  })

  test("10番目の部屋の行は番号のキーを案内しない", () => {
    const html = hubSidebarHtml(
      groupRooms(Array.from({ length: 10 }, (_, index) => room(7327 + index, ALPHA))),
      PAGE,
    )
    const tenth =
      /data-port="7336"><button type="button" class="room-row" aria-pressed="false" title="([^"]*)"/.exec(
        html,
      )

    expect(tenth?.[1]).toContain("キーなし")
  })

  describe("行の「⋯」のメニュー", () => {
    const BRING_TO_FRONT = { ...PAGE, bringToFrontHref: "/room-grid/bring-to-front?t=架空の鍵" }

    function menuOf(html: string, port: number): string {
      return (
        new RegExp(
          `<div class="room-menu" id="room-menu-${String(port)}"[^>]*>([\\s\\S]*?)</div></li>`,
        ).exec(html)?.[0] ?? ""
      )
    }

    test("行ごとの「⋯」は本体の兄弟で、自分の行のメニュー（popover の menu）を開く", () => {
      const html = hubSidebarHtml(groupRooms([room(7327, ALPHA), room(7328, ALPHA)]), PAGE)
      const mores = [
        ...html.matchAll(
          /<\/button><button type="button" class="row-more" popovertarget="([^"]+)" aria-haspopup="menu" aria-label="([^"]+)">⋯<\/button>/g,
        ),
      ]

      expect(mores.map((more) => [more[1], more[2]])).toEqual([
        ["room-menu-7327", "架空の間 7327の操作"],
        ["room-menu-7328", "架空の間 7328の操作"],
      ])
      expect(menuOf(html, 7327)).toMatch(
        /^<div class="room-menu" id="room-menu-7327" popover role="menu"/,
      )
    })

    test("部屋の見出しの下に「開く」（番号のキーを添える）と「元のタブへ」が並び、項目は Tab の順に入らない", () => {
      const menu = menuOf(hubSidebarHtml(groupRooms([room(7327, ALPHA)]), BRING_TO_FRONT), 7327)
      const items = [
        ...menu.matchAll(
          /<button type="button" class="([^"]+)" role="menuitem" tabindex="-1">(.*?)<\/button>/g,
        ),
      ]

      expect(menu).toContain(
        `<div class="room-menu-group" role="group" aria-label="部屋 架空の間 7327"><div class="room-menu-heading" aria-hidden="true">部屋 架空の間 7327</div>`,
      )
      expect(items.map((item) => [item[1], item[2]])).toEqual([
        ["room-menu-open", "開く<kbd>⌃⌥1</kbd>"],
        ["room-bring-to-front", "元のタブへ"],
      ])
      expect(menu.match(/<button /g)).toHaveLength(items.length)
    })

    test("10番目の部屋の「開く」は番号のキーを添えない", () => {
      const html = hubSidebarHtml(
        groupRooms(Array.from({ length: 10 }, (_, index) => room(7327 + index, ALPHA))),
        PAGE,
      )

      expect(menuOf(html, 7336)).toContain(`role="menuitem" tabindex="-1">開く</button>`)
    })

    test("移動の経路が無ければ「元のタブへ」を出さない", () => {
      const html = hubSidebarHtml(groupRooms([room(7327, ALPHA)]), PAGE)

      expect(html).not.toContain("元のタブへ")
      expect(html).not.toContain("room-bring-to-front")
    })

    test("項目の無い作業ツリーの組は見出しごと出さない", () => {
      const menu = menuOf(hubSidebarHtml(groupRooms([room(7327, ALPHA)]), BRING_TO_FRONT), 7327)

      expect(menu).not.toContain("作業ツリー")
      expect(menu.match(/role="group"/g)).toHaveLength(1)
    })

    test("行の結果の置き場（初めは隠す）を置く", () => {
      const html = hubSidebarHtml(groupRooms([room(7327, ALPHA)]), BRING_TO_FRONT)

      expect(html).toContain(`<span class="row-result" role="status" hidden></span>`)
    })
  })
})
