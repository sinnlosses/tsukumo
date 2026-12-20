// 格子1枚ぶんの HTML の組み立てを検証する。

import { describe, expect, test } from "vitest"

import { roomDigestScript } from "../../../scripts/hub/room-digest-script.ts"
import { buildRoomGridHtml } from "../../../scripts/hub/room-grid-page.ts"
import {
  type Room,
  roomGridBringToFrontPath,
  roomGridPath,
  roomGridStopAllPath,
} from "../../../scripts/hub/room-grid.ts"
import { roomViewScript } from "../../../scripts/hub/room-view-script.ts"
import { ROOM_STATUS_MARKS } from "../../../src/browser/components/page/conversation/domain/room-status.ts"
import {
  GRID_KEY_MESSAGE_KIND,
  GRID_ROOM_EXPANDED_MESSAGE_KIND,
  GRID_ROOM_READY_MESSAGE_KIND,
  GRID_ROOM_STATUS_MESSAGE_KIND,
  GRID_TOGGLE_MESSAGE_KIND,
} from "../../../src/browser/lib/grid-key.ts"

const FAKE_TOKEN_A = "fake0000aaaa1111bbbb2222cccc3333"
const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"
const PAGE = {
  reloadHref: roomGridPath(FAKE_GRID_KEY),
  stopAll: { href: roomGridStopAllPath(FAKE_GRID_KEY), roomPorts: [] },
}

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

  test("見出しは部屋の名前と作業ツリー名で、作業ツリー名と同じブランチとポートは title にだけ載る", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const title =
      /<button type="button" class="room-title" title="([^"]*)"[^>]*>(.*?)<\/button>/.exec(html)

    expect(title?.[1]).toBe("空色の間 ・ tsukumo-6 ・ tsukumo-6 ・ 7327")
    expect(title?.[2]).toBe(
      `<span class="room-name">空色の間</span><span class="room-place">tsukumo-6</span>`,
    )
  })

  test("ブランチが作業ツリー名と違えば見出しに続ける", () => {
    const html = buildRoomGridHtml([room({ branch: "feature-x" })], PAGE)
    expect(html).toContain(`<span class="room-place">tsukumo-6 ・ feature-x</span>`)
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

  test("<script> は1つで、部屋から渡るキーと知らせと一覧の行の様子の受け口が入り、ページを離れるときに何も送らない", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1])

    expect(scripts).toHaveLength(1)
    expect(scripts[0]).not.toContain("sendBeacon")
    expect(scripts[0]).not.toContain("pagehide")
    expect(scripts[0]).toContain(JSON.stringify(GRID_KEY_MESSAGE_KIND))
    expect(scripts[0]).toContain(JSON.stringify(GRID_TOGGLE_MESSAGE_KIND))
    expect(scripts[0]).toContain(JSON.stringify(GRID_ROOM_READY_MESSAGE_KIND))
    expect(scripts[0]).toContain(JSON.stringify(GRID_ROOM_EXPANDED_MESSAGE_KIND))
    expect(scripts[0]).toContain(roomDigestScript())
    expect(scripts[0]).toContain(roomViewScript())
  })

  test("body の直下はサイドバー・舞台・確認のダイアログだけで、ほかに浮く部品を持たない", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const body = /<body data-view="grid">([\s\S]*?)<script>/.exec(html)?.[1] ?? ""

    expect(body).toMatch(
      /^\n<aside class="hub-sidebar" id="hub-sidebar"[\s\S]*<\/aside>\n<main class="hub-stage">\n<div class="room-grid">[\s\S]*<\/main>\n<dialog class="stop-hub-dialog"[\s\S]*<\/dialog>\n$/,
    )
  })

  test("マスの頭は番号・名前・開くだけで、状態の語の置き場を持たない", () => {
    const html = buildRoomGridHtml(
      [room(), room({ port: 7328, name: "若草の間", url: "http://127.0.0.1:7328/" })],
      PAGE,
    )
    const heads = [...html.matchAll(/<h2>([\s\S]*?)<\/h2>/g)].map((head) => head[1] ?? "")

    expect(heads).toHaveLength(2)
    heads.forEach((head) => {
      expect(head).toMatch(
        /^<span class="room-number">\d<\/span><button type="button" class="room-title" /,
      )
      expect(head).not.toContain("status")
    })
  })

  test("マスと行と script の並びは、ポートの順でなくリポジトリの群の順で番号を振る", () => {
    const alpha = { name: "架空のリポジトリA", path: "~/架空/alpha" }
    const beta = { name: "架空のリポジトリB", path: "~/架空/beta" }
    const html = buildRoomGridHtml(
      [
        room({ port: 7327, repository: alpha }),
        room({ port: 7328, url: "http://127.0.0.1:7328/", repository: beta }),
        room({ port: 7329, url: "http://127.0.0.1:7329/", repository: alpha }),
        room({ port: 7330, url: "http://127.0.0.1:7330/" }),
      ],
      PAGE,
    )
    const cells = [
      ...html.matchAll(
        /<section class="room" data-port="(\d+)">\n<h2><span class="room-number">(\d+)</g,
      ),
    ]
    const rows = [
      ...html.matchAll(
        /<li class="sidebar-row" data-kind="room" data-port="(\d+)">[\s\S]*?<span class="room-number">(\d+)<\/span>/g,
      ),
    ]
    const expected = [
      ["7327", "1"],
      ["7329", "2"],
      ["7328", "3"],
      ["7330", "4"],
    ]

    expect(cells.map((cell) => [cell[1], cell[2]])).toEqual(expected)
    expect(rows.map((row) => [row[1], row[2]])).toEqual(expected)
    expect(html).toContain("const ports = [7327,7329,7328,7330];")
  })

  test("部屋から渡る状態の語の受け口と記号と字の表が入る", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ""

    expect(script).toContain(JSON.stringify(GRID_ROOM_STATUS_MESSAGE_KIND))
    expect(script).toContain(JSON.stringify(ROOM_STATUS_MARKS))
  })

  test("部屋から届いた ⌥⌥ は、選んでいる部屋でなく送り主の部屋を開く入力にする", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ""
    const toggleBranch =
      /if \(event\.data\?\.kind === toggleMessageKind\) \{([\s\S]*?)\n {4}\}/.exec(script)?.[1] ??
      ""

    expect(toggleBranch).toContain(`input("open", ports[index])`)
    expect(toggleBranch).not.toContain("page-toggle")
  })

  test("部屋ごとの状態の語と未読の印を sessionStorage の鍵1つに書き、読み込みのときに読み戻す", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ""

    expect(script).toContain(JSON.stringify("tsukumo-hub-room-statuses"))
    expect(script).toContain("sessionStorage.getItem(")
    expect(script).toContain("sessionStorage.setItem(")
  })

  test("狭い幅では、マスの列の下限を舞台の幅で頭打ちにする", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? ""

    expect(style).toContain("minmax(min(100%, max(520px, ")
  })

  test("CSS は body をサイドバーの幅と舞台の2列にし、全面ではサイドバーを隠し、格子のあいだは行のセリフを隠す", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? ""

    expect(style).toMatch(
      / {2}body \{[^}]*grid-template-columns: var\(--list-width\) minmax\(0, 1fr\);/,
    )
    expect(style).toContain(`body[data-view="full"] .hub-sidebar { display: none; }`)
    expect(style).toMatch(/body\[data-view="grid"\] \.row-speech[^{]*\{ display: none; \}/)
  })

  test("CSS で窓に固定するのは開いた部屋だけで、サイドバーは文書の流れに置く", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? ""
    const fixedSelectors = [...style.matchAll(/([^{}]+)\{[^}]*position: fixed/g)].map((rule) =>
      rule[1]?.trim(),
    )

    expect(fixedSelectors).toEqual([".room[data-selected]"])
  })

  test("部屋が0件でも壊れず、並べる部屋が無いことを出す", () => {
    const html = buildRoomGridHtml([], PAGE)
    expect(html).toContain("<title>")
    expect(html).toContain("並べる部屋が無い")
  })

  test("移動の経路があれば、port を持つ各マスの頭に「元のタブへ」と隠れた結果の置き場が出て、script に経路が入る", () => {
    const html = buildRoomGridHtml(
      [room(), room({ port: 7328, name: "若草の間", url: "http://127.0.0.1:7328/" })],
      { ...PAGE, bringToFrontHref: roomGridBringToFrontPath(FAKE_GRID_KEY) },
    )
    const buttons = [
      ...html.matchAll(
        /<section class="room" data-port="(\d+)">\n<h2>[^\n]*<span class="room-bring-to-front-result" role="status" hidden><\/span><button type="button" class="[^"]*room-bring-to-front">元のタブへ<\/button>/g,
      ),
    ]
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ""

    expect(buttons.map((button) => button[1])).toEqual(["7327", "7328"])
    expect(script).toContain(JSON.stringify(`/room-grid/bring-to-front?t=${FAKE_GRID_KEY}`))
    expect(script).toContain(`method: "POST"`)
  })

  test("移動の経路が無ければ「元のタブへ」も結果の置き場も出ず、script は移動の POST を送らない", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ""

    expect(html).not.toContain("元のタブへ")
    expect(html).not.toContain(`<span class="room-bring-to-front-result"`)
    expect(script).not.toContain("/room-grid/bring-to-front")
  })

  test.each([
    ["部屋があるとき", [room()]],
    ["部屋が0件のとき", []],
  ])(
    "%s、キャンセルに初めのフォーカスがある「全部止めて終わる」の確認のダイアログを置く",
    (_name, rooms) => {
      const html = buildRoomGridHtml(rooms, PAGE)
      const dialog = /<dialog class="stop-hub-dialog"[\s\S]*?<\/dialog>/.exec(html)?.[0] ?? ""

      expect(dialog).toContain(
        `<button type="button" class="stop-hub-cancel" autofocus>キャンセル</button>`,
      )
      expect(dialog).toContain(
        `<button type="button" class="stop-hub-confirm">全部止めて終わる</button>`,
      )
    },
  )

  test("script は確認のダイアログをモーダルで開き、鍵入りの全部止めての URL へ POST し、止まる部屋のポートを持つ", () => {
    const html = buildRoomGridHtml([room()], {
      ...PAGE,
      stopAll: { href: roomGridStopAllPath(FAKE_GRID_KEY), roomPorts: [7327] },
    })
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ""

    expect(script).toContain("stopDialog.showModal()")
    expect(script).toContain(JSON.stringify(`/room-grid/stop-all?t=${FAKE_GRID_KEY}`))
    expect(script).toContain("const stopRoomPorts = [7327];")
    expect(script).toContain(`method: "POST"`)
  })

  test("拡大のラジオを置かない（表示は script が持ち、読み直しは sessionStorage から戻す）", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    expect(html).not.toContain(`type="radio"`)
    expect(html).not.toContain("room-focus")
  })

  test("幅のつまみは、サイドバーの中でサイドバーを指すフォーカスできる縦の仕切りとして置く", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const sidebar = /<aside class="hub-sidebar"[\s\S]*?<\/aside>/.exec(html)?.[0] ?? ""
    const resizer = /<div class="list-resizer"([^>]*)>/.exec(sidebar)?.[1] ?? ""

    expect(resizer).toContain(`role="separator"`)
    expect(resizer).toContain(`aria-orientation="vertical"`)
    expect(resizer).toContain(`aria-controls="hub-sidebar"`)
    expect(resizer).toContain(`tabindex="0"`)
  })
})
