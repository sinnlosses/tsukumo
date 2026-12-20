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

  test("部屋に並びの順の番号を振り、コントローラーに格子と一覧の切り替えと番号の札を並べる", () => {
    const html = buildRoomGridHtml(
      [room(), room({ port: 7328, name: "若草の間", url: "http://127.0.0.1:7328/" })],
      PAGE,
    )
    const pads = [
      ...html.matchAll(
        /<button type="button" class="grid-pad" data-port="(\d+)"[^>]*>([^<]+)<\/button>/g,
      ),
    ]
    const switches = [
      ...html.matchAll(/<button type="button" data-view="(\w+)"[^>]*>([^<]+)<\/button>/g),
    ]

    expect(pads.map((pad) => [pad[1], pad[2]])).toEqual([
      ["7327", "1"],
      ["7328", "2"],
    ])
    expect(switches.map((entry) => [entry[1], entry[2]])).toEqual([
      ["grid", "格子"],
      ["list", "一覧"],
    ])
    expect(html).toContain(
      `<span class="room-number">2</span><span class="room-status" hidden></span><button type="button" class="room-title" `,
    )
  })

  test("一覧の行が部屋ごとに port 付きで並び、様子の字は HTML に持たない", () => {
    const html = buildRoomGridHtml(
      [room(), room({ port: 7328, name: "若草の間", url: "http://127.0.0.1:7328/" })],
      PAGE,
    )
    const rows = [...html.matchAll(/<button type="button" class="room-row" data-port="(\d+)"/g)]
    const emptySlots = [
      `<img class="row-face" alt="" hidden>`,
      `<span class="row-track"></span>`,
      `<span class="row-speaker"></span><span class="row-speech-text"></span>`,
    ]

    expect(rows.map((row) => row[1])).toEqual(["7327", "7328"])
    emptySlots.forEach((slot) => {
      expect(html.split(slot)).toHaveLength(3)
    })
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

  test("狭い幅では、マスの列の下限を画面の幅で頭打ちにし、コントローラーの案内を隠す", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? ""
    const narrow = /@media \(max-width: 600px\) \{([\s\S]*?)\n {2}\}/.exec(style)?.[1] ?? ""

    expect(style).toContain("minmax(min(100%, max(520px, ")
    expect(narrow).toMatch(/\.grid-hint \{ display: none; \}/)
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

  test("移動の経路があれば、各マスの頭に port 入りの「元のタブへ」と隠れた結果の置き場が出て、script に経路が入る", () => {
    const html = buildRoomGridHtml(
      [room(), room({ port: 7328, name: "若草の間", url: "http://127.0.0.1:7328/" })],
      { ...PAGE, bringToFrontHref: roomGridBringToFrontPath(FAKE_GRID_KEY) },
    )
    const buttons = [
      ...html.matchAll(
        /<span class="room-bring-to-front-result" role="status" hidden><\/span><button type="button" class="[^"]*room-bring-to-front" data-port="(\d+)">元のタブへ<\/button>/g,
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
    "%s、コントローラーの「再読み込み」の後ろに「全部止めて終わる」を置き、キャンセルに初めのフォーカスがある確認のダイアログを置く",
    (_name, rooms) => {
      const html = buildRoomGridHtml(rooms, PAGE)
      const controller = /<nav class="grid-controller"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? ""
      const dialog = /<dialog class="stop-hub-dialog"[\s\S]*?<\/dialog>/.exec(html)?.[0] ?? ""

      expect(controller).toMatch(
        /class="room-grid-reload"[\s\S]*<button type="button" class="stop-hub">全部止めて終わる<\/button>/,
      )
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

  test("部屋が0件なら切り替えも札も一覧の幅のつまみも出さない", () => {
    const html = buildRoomGridHtml([], PAGE)
    expect(html).not.toContain(`<span class="grid-switch">`)
    expect(html).not.toContain(`<button type="button" class="grid-pad"`)
    expect(html).not.toContain(`<button type="button" class="room-row"`)
    expect(html).not.toContain(`class="list-resizer"`)
  })

  test("一覧の幅のつまみは、一覧を指すフォーカスできる縦の仕切りとして置く", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const resizer = /<div class="list-resizer"([^>]*)>/.exec(html)?.[1] ?? ""

    expect(html).toContain(`<ol class="room-list" id="room-list">`)
    expect(resizer).toContain(`role="separator"`)
    expect(resizer).toContain(`aria-orientation="vertical"`)
    expect(resizer).toContain(`aria-controls="room-list"`)
    expect(resizer).toContain(`tabindex="0"`)
  })
})
