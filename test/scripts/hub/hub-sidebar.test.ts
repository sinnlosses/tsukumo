// ハブのページの左のサイドバーの HTML を検証する。

import { describe, expect, test } from "vitest"

import { hubSidebarHtml } from "../../../scripts/hub/hub-sidebar.ts"
import {
  type RoomRepository,
  roomGridPath,
  roomGridStopAllPath,
} from "../../../scripts/hub/room-grid.ts"
import { groupRooms } from "../../../scripts/hub/room-group.ts"
import type {
  FailedReason,
  RoomOwner,
  RoomSlot,
  RowOnlySlot,
} from "../../../scripts/hub/room-slot.ts"
import { ROOM_STATUS_MARKS } from "../../../src/browser/components/page/conversation/domain/room-status.ts"

const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"
const PAGE = {
  reloadHref: roomGridPath(FAKE_GRID_KEY),
  stopAll: { href: roomGridStopAllPath(FAKE_GRID_KEY), roomPorts: [] },
  removableWorktrees: [],
  addRoom: { home: "/架空" },
}
const ALPHA = { name: "架空のリポジトリA", path: "~/架空/alpha" } satisfies RoomRepository
const BETA = { name: "架空のリポジトリB", path: "/架空/beta" } satisfies RoomRepository
const EXTERNAL = { kind: "external" } satisfies RoomOwner

function spawnedBy(index: number): RoomOwner {
  return {
    kind: "spawned",
    child: { index, pid: 100 + index, cwd: "/架空/作業場", logPath: `/架空/${String(index)}.log` },
  }
}

function room(port: number, repository?: RoomRepository, owner: RoomOwner = EXTERNAL): RoomSlot {
  return {
    kind: "running",
    room: {
      port,
      name: `架空の間 ${String(port)}`,
      url: `http://127.0.0.1:${String(port)}/`,
      cwd: `/架空/架空の作業ツリー-${String(port)}`,
      worktree: `架空の作業ツリー-${String(port)}`,
      ...(repository === undefined ? {} : { repository }),
    },
    owner,
  }
}

const PLACE = {
  index: 3,
  cwd: "/架空/作業ツリー-3",
  logPath: "/架空/hub-log/3.log",
  worktree: "作業ツリー-3",
  repository: ALPHA,
}

function failed(reason: FailedReason): RowOnlySlot {
  return { ...PLACE, kind: "failed", reason }
}

const ROOMS = [room(7327, BETA), room(7328), room(7329, ALPHA), room(7330, BETA)]

describe("hubSidebarHtml", () => {
  test("リポジトリの群ごとに見出し（名前と部屋の数）と行を並べ、git の外の部屋は最後の「ほかのディレクトリ」の群に並べる", () => {
    const html = hubSidebarHtml(groupRooms(ROOMS), PAGE)
    const groups = [
      ...html.matchAll(
        /<section class="room-group"[^>]*>\n<h2 class="room-group-head"[^>]*>(.*?)<\/h2>([\s\S]*?)<\/section>/g,
      ),
    ].map((group) => ({
      head: group[1]?.replace(/<button [\s\S]*<\/button>$/, ""),
      rows: [
        ...(group[2] ?? "").matchAll(/data-port="(\d+)"[\s\S]*?<span class="room-number">(\d+)</g),
      ].map((row) => [row[1], row[2]]),
    }))

    expect(groups).toEqual([
      {
        head: `<span class="room-group-name">架空のリポジトリB</span><span class="room-group-count">2部屋</span>`,
        rows: [
          ["7327", "1"],
          ["7330", "2"],
        ],
      },
      {
        head: `<span class="room-group-name">架空のリポジトリA</span><span class="room-group-count">1部屋</span>`,
        rows: [["7329", "3"]],
      },
      {
        head: `<span class="room-group-name">ほかのディレクトリ</span><span class="room-group-count">1部屋</span>`,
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

  test("下端に、持ち主で数えた起こした部屋と外の部屋の数と「全部止めて終わる」を置く", () => {
    const html = hubSidebarHtml(
      groupRooms([
        room(7327, BETA, spawnedBy(1)),
        room(7328),
        room(7329, ALPHA, spawnedBy(2)),
        room(7330, BETA),
        room(7331, BETA),
      ]),
      PAGE,
    )
    const foot = /<div class="sidebar-foot">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? ""

    expect(foot).toContain(`<span class="sidebar-count">起こした 2・外 3</span>`)
    expect(foot).toContain(`<button type="button" class="stop-hub">全部止めて終わる</button>`)
  })

  test("外の部屋の行だけ、状態の語の前に「外」の印を出す", () => {
    const html = hubSidebarHtml(
      groupRooms([room(7327, ALPHA, spawnedBy(1)), room(7328, ALPHA)]),
      PAGE,
    )
    const heads = [
      ...html.matchAll(/data-port="(\d+)"[\s\S]*?<span class="row-head">([\s\S]*?)<\/span>\n/g),
    ].map((row) => [row[1], row[2]?.includes(`<span class="row-external"`)])

    expect(heads).toEqual([
      ["7327", false],
      ["7328", true],
    ])
    expect(html).toContain(
      `<span class="row-external" title="ハブが起こしていない部屋。止める操作は出さない">外</span><span class="row-status" hidden></span>`,
    )
  })

  test("起動中と失敗の行は、番号を持たず押して開くボタンでない本体に作業ツリーの名前と状態の語を出し、部屋の行のあとに並ぶ", () => {
    const html = hubSidebarHtml(
      groupRooms([room(7327, ALPHA), { ...PLACE, kind: "starting", step: "room" }]),
      PAGE,
    )
    const rows = [...html.matchAll(/<li class="sidebar-row"([^>]*)>([\s\S]*?)<\/li>/g)]
    const starting = rows[1]?.[2] ?? ""

    expect(rows.map((row) => row[1])).toEqual([
      ` data-kind="room" data-port="7327"`,
      ` data-kind="starting" data-child="3"`,
    ])
    expect(starting).not.toContain("room-number")
    expect(starting).not.toMatch(/^<button/)
    expect(starting).toContain(
      `<span class="row-name">作業ツリー-3</span><span class="row-status" data-status="starting" data-mark="">起動中</span>`,
    )
  })

  test.each([
    ["exited", "起こせなかった", "所在を書く前に終わった"],
    ["ended", "終わった", "部屋が終わった（落ちたか、中で終えた）"],
  ] as const)(
    "失敗の行（%s）は状態の語「%s」と理由「%s」と「ログを開く」を出す",
    (reason, status, detail) => {
      const html = hubSidebarHtml(groupRooms([failed(reason)]), PAGE)

      expect(html).toContain(`<li class="sidebar-row" data-kind="failed" data-child="3">`)
      expect(html).toContain(`data-status="failed" data-mark="✕">${status}</span>`)
      expect(html).toContain(
        `<span class="row-note">${detail}</span><button type="button" class="row-log room-log">ログを開く</button>`,
      )
    },
  )

  test.each([
    ["worktree", "作業ツリーを作っている（git worktree add）…"],
    ["setup", "依存を入れている（pnpm install）…"],
    ["room", "部屋を起こしている…"],
  ] as const)("起動中の行（段 %s）は「%s」を出す", (step, note) => {
    const html = hubSidebarHtml(groupRooms([{ ...PLACE, kind: "starting", step }]), PAGE)

    expect(html).toContain(`<span class="row-note">${note}</span>`)
  })

  test.each([
    [
      "worktree",
      "作れなかった",
      "作業ツリーを作れなかった（fatal: 架空の理由）",
      { message: "fatal: 架空の理由" },
    ],
    [
      "setup",
      "起こせなかった",
      "依存を入れられなかった（作業ツリーは残した）（ERR_架空）",
      { message: "ERR_架空" },
    ],
    ["worktree", "作れなかった", "作業ツリーを作れなかった", {}],
  ] as const)(
    "準備の失敗の行（%s）は状態の語「%s」と理由「%s」を出し、メニューに「起こし直す」を出さない",
    (reason, status, note, extra) => {
      const html = hubSidebarHtml(
        groupRooms([{ ...PLACE, kind: "failed", reason, ...extra }]),
        PAGE,
      )
      const items = [
        ...html.matchAll(/<button type="button" class="([^"]+)" role="menuitem" tabindex="-1">/g),
      ].map((item) => item[1])

      expect(html).toContain(`data-status="failed" data-mark="✕">${status}</span>`)
      expect(html).toContain(`<span class="row-note">${note}</span>`)
      expect(items).toEqual(["room-log", "room-dismiss"])
    },
  )

  test("部屋が0件なら行を出さず、下端と幅のつまみは出す", () => {
    const html = hubSidebarHtml(groupRooms([]), PAGE)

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

    function menuItemsOf(html: string, menuId: string): readonly (readonly string[])[] {
      const menu =
        new RegExp(`<div class="room-menu" id="${menuId}"[^>]*>([\\s\\S]*?)</div></li>`).exec(
          html,
        )?.[1] ?? ""
      return [
        ...menu.matchAll(
          /<button type="button" class="([^"]+)" role="menuitem" tabindex="-1">([^<]*)/g,
        ),
      ].map((item) => [item[1] ?? "", item[2] ?? ""])
    }

    test("ハブが起こした部屋は 開く・起こし直す・ログを開く・部屋を止める… で、移動の経路があっても「元のタブへ」を出さない", () => {
      const html = hubSidebarHtml(groupRooms([room(7327, ALPHA, spawnedBy(1))]), BRING_TO_FRONT)

      expect(menuItemsOf(html, "room-menu-7327")).toEqual([
        ["room-menu-open", "開く"],
        ["room-restart", "起こし直す"],
        ["room-log", "ログを開く"],
        ["room-stop", "部屋を止める…"],
      ])
    })

    test("ハブが起こした部屋の行の器は、操作の宛先の子の番号と、確認の文に使う部屋と作業ツリーの名前を持つ", () => {
      const html = hubSidebarHtml(groupRooms([room(7327, ALPHA, spawnedBy(1))]), PAGE)

      expect(html).toContain(
        `<li class="sidebar-row" data-kind="room" data-port="7327" data-child="1" data-room="架空の間 7327" data-worktree="架空の作業ツリー-7327">`,
      )
    })

    test("外の部屋は 開く・元のタブへ だけで、行の器は子の番号を持たない", () => {
      const html = hubSidebarHtml(groupRooms([room(7327, ALPHA)]), BRING_TO_FRONT)

      expect(menuItemsOf(html, "room-menu-7327")).toEqual([
        ["room-menu-open", "開く"],
        ["room-bring-to-front", "元のタブへ"],
      ])
      expect(html).not.toContain("data-child")
    })

    test.each([
      [
        "起動中",
        { ...PLACE, kind: "starting", step: "room" } as const,
        [
          ["room-log", "ログを開く"],
          ["room-stop", "止める"],
        ],
      ],
      [
        "失敗",
        failed("exited"),
        [
          ["room-restart", "起こし直す"],
          ["room-log", "ログを開く"],
          ["room-dismiss", "行を消す"],
        ],
      ],
    ])(
      "%sの行は「⋯」と結果の置き場を持ち、メニューは作業ツリーの見出しの下に並ぶ",
      (_name, slot, items) => {
        const html = hubSidebarHtml(groupRooms([slot]), PAGE)

        expect(html).toContain(
          `<button type="button" class="row-more" popovertarget="room-menu-child-3" aria-haspopup="menu" aria-label="作業ツリー-3の操作">⋯</button><span class="row-result" role="status" hidden></span>`,
        )
        expect(html).toContain(
          `<div class="room-menu-heading" aria-hidden="true">作業ツリー 作業ツリー-3</div>`,
        )
        expect(menuItemsOf(html, "room-menu-child-3")).toEqual(items)
      },
    )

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

describe("頭", () => {
  const html = hubSidebarHtml(groupRooms([room(7327, ALPHA)]), PAGE)
  const head =
    /<div class="sidebar-head">\n([\s\S]*?)\n<\/div>\n<div class="sidebar-body">/.exec(html)?.[1] ??
    ""

  test("1行に、印・答え待ちのボタン・格子｜一覧・「＋」・「↻」を並べ、印は title に名前を持つ", () => {
    const order = ["sidebar-mark", "jump-awaiting", "grid-switch", "add-room", "room-grid-reload"]
    const positions = order.map((name) => head.indexOf(`class="${name}`))

    expect(head).not.toContain("\n")
    expect(positions).toEqual(positions.toSorted((a, b) => a - b))
    expect(positions).not.toContain(-1)
    expect(head).toMatch(/<span class="sidebar-mark"[^>]*title="tsukumo-hub"[^>]*>◫<\/span>/)
    expect(head).not.toContain("sidebar-name")
  })

  test("切り替えは格子と一覧の2つのボタンを data-view つきで持つ", () => {
    const switches = [
      ...head.matchAll(/<button type="button" data-view="(\w+)"[^>]*>([^<]+)<\/button>/g),
    ]

    expect(switches.map((entry) => [entry[1], entry[2]])).toEqual([
      ["grid", "格子"],
      ["list", "一覧"],
    ])
  })

  test("「＋」と「↻」は図柄だけで、aria-label と title を持つ", () => {
    expect(head).toContain(
      `<button type="button" class="add-room" title="部屋を追加" aria-label="部屋を追加">＋</button>`,
    )
    expect(head).toContain(
      `<a class="room-grid-reload" href="${PAGE.reloadHref}" title="再読み込み" aria-label="再読み込み">↻</a>`,
    )
  })

  test("答え待ちのボタンは答え待ちの図柄と語と件数を別の要素に分け、語は title と aria-label に残す", () => {
    const { mark, label } = ROOM_STATUS_MARKS["awaiting-answer"]

    expect(head).toContain(
      `<button type="button" class="jump-awaiting" title="${label}の部屋へ移る（⌃⌥A）" aria-label="${label}" hidden><span class="jump-mark" aria-hidden="true">${mark}</span><span class="jump-label">${label}</span> <span class="jump-count">0</span></button>`,
    )
  })

  test("部屋が0件なら切り替えを出さず「＋」と「↻」は出す", () => {
    const empty = hubSidebarHtml(groupRooms([]), PAGE)

    expect(empty).not.toContain("grid-switch")
    expect(empty).toContain(`class="add-room"`)
    expect(empty).toContain(`class="room-grid-reload"`)
  })
})

describe("群の見出し", () => {
  const html = hubSidebarHtml(groupRooms([room(7327, ALPHA), room(7328, ALPHA), room(7329)]), PAGE)
  const heads = [...html.matchAll(/<h2 class="room-group-head"([^>]*)>(.*?)<\/h2>/g)]

  test("名前と部屋の数と作業ツリーを作る「＋」を出し、パスは見出しの title に入れる", () => {
    expect(heads[0]?.[1]).toBe(` title="~/架空/alpha"`)
    expect(heads[0]?.[2]).toBe(
      `<span class="room-group-name">架空のリポジトリA</span><span class="room-group-count">2部屋</span><button type="button" class="worktree-create" data-repository="~/架空/alpha" title="このリポジトリに作業ツリーを作る" aria-label="架空のリポジトリAに作業ツリーを作る">＋</button>`,
    )
    expect(html).not.toContain("room-group-path")
  })

  test("「ほかのディレクトリ」の群は部屋の数だけで、「＋」も title も持たない", () => {
    expect(heads[1]?.[1]).toBe("")
    expect(heads[1]?.[2]).toBe(
      `<span class="room-group-name">ほかのディレクトリ</span><span class="room-group-count">1部屋</span>`,
    )
  })

  test("部屋の数に、部屋の無い作業ツリーを数えない", () => {
    const withFree = hubSidebarHtml(
      groupRooms(
        [room(7327, ALPHA)],
        [{ repository: ALPHA, worktrees: [{ path: "/架空/空き", cwds: [] }] }],
      ),
      PAGE,
    )

    expect(withFree).toContain(`<span class="room-group-count">1部屋</span>`)
  })
})

describe("部屋の無い作業ツリーの行", () => {
  const html = hubSidebarHtml(
    groupRooms(
      [],
      [{ repository: ALPHA, worktrees: [{ path: "/架空/作業-2", branch: "別の枝", cwds: [] }] }],
    ),
    PAGE,
  )
  const row = /<li class="sidebar-row" data-kind="roomless"([^>]*)>([\s\S]*?)<\/li>/.exec(html)

  test("枠の無い1行に、破線の丸の印・名前・「部屋なし」・様子・「起こす」をこの順に並べる", () => {
    const body = row?.[2] ?? ""
    const order = ["free-mark", "row-name", "room-place", "worktree-state", "worktree-start"]
    const positions = order.map((name) => body.indexOf(`class="${name}`))

    expect(row?.[1]).toBe(` data-worktree-path="/架空/作業-2" title="/架空/作業-2"`)
    expect(positions).toEqual(positions.toSorted((a, b) => a - b))
    expect(positions).not.toContain(-1)
    expect(body).toContain(`<span class="row-name">作業-2</span>`)
    expect(body).toContain(`<span class="room-place">部屋なし ・ 別の枝</span>`)
    expect(body).toContain(`<span class="worktree-state" hidden></span>`)
    expect(body).toContain(`<button type="button" class="worktree-start">起こす</button>`)
    expect(body).not.toContain("room-number")
    expect(body).not.toContain("room-row")
    expect(body).not.toContain("row-head")
  })
})

describe("レーンの作業ツリーの行", () => {
  const html = hubSidebarHtml(
    groupRooms(
      [],
      [
        {
          repository: ALPHA,
          worktrees: [
            { path: "/架空/本体", cwds: [] },
            { path: "/架空/lane-gh-1", cwds: [], lane: { task: "架空甲", state: "ACTIVE" } },
            { path: "/架空/lane-gh-2", cwds: [], lane: { task: "架空乙", state: "LEFTOVER" } },
          ],
        },
      ],
    ),
    PAGE,
  )

  test("起点の行の下に入れ子で出し、メニューも「起こす」も持たない", () => {
    const kinds = [...html.matchAll(/<li class="sidebar-row[^"]*" data-kind="([^"]+)"/g)].map(
      (match) => match[1],
    )
    const lane = /data-lane-task="架空甲"[^>]*>(.*?)<\/li>/.exec(html)

    expect(kinds).toEqual(["roomless", "lane", "lane"])
    expect(lane?.[1]).toContain("↳ レーン 架空甲")
    expect(lane?.[1]).toContain("lane-gh-1・tw が管理")
    expect(lane?.[1]).not.toContain("解放待ち")
    expect(lane?.[1]).not.toContain("<button")
    expect(html.match(/worktree-start/g)).toHaveLength(1)
  })

  test("着手の記録が無いレーンには「解放待ち」を添える", () => {
    expect(html).toContain("lane-gh-2・解放待ち・tw が管理")
  })
})
