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
import type { RoomOwner, RoomSlot } from "../../../scripts/hub/room-slot.ts"
import { roomViewScript } from "../../../scripts/hub/room-view-script.ts"
import type { WorktreeCreationChoice } from "../../../scripts/hub/worktree-create.ts"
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
const HOME = "/架空/ホーム"
const PAGE = {
  reloadHref: roomGridPath(FAKE_GRID_KEY),
  stopAll: { href: roomGridStopAllPath(FAKE_GRID_KEY), roomPorts: [] },
  actions: { key: FAKE_GRID_KEY, revision: 4 },
  addRoom: { worktrees: [], creations: [], home: HOME },
  repositories: [],
  removableWorktrees: [],
}

const CREATION = {
  repository: { name: "架空のリポジトリ", path: "~/架空/本体/repo" },
  name: "repo-6",
  series: { base: "repo", min: 2, max: 5 },
  parent: `${HOME}/架空/作業場`,
  branches: ["main", "release"],
  defaultBranch: "main",
  hasLockfile: true,
} satisfies WorktreeCreationChoice

describe("buildRoomGridHtml", () => {
  function room(overrides: Partial<Room> = {}, owner: RoomOwner = { kind: "external" }): RoomSlot {
    return {
      kind: "running",
      room: {
        port: 7327,
        name: "空色の間",
        url: `http://127.0.0.1:7327/?t=${FAKE_TOKEN_A}`,
        cwd: "/架空/tsukumo-6",
        worktree: "tsukumo-6",
        branch: "tsukumo-6",
        ...overrides,
      },
      owner,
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

  test("body の直下はサイドバー・舞台と、全部止める確認・部屋の追加・部屋の確認のダイアログだけで、ほかに浮く部品を持たない", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const body = /<body data-view="grid">([\s\S]*?)<script>/.exec(html)?.[1] ?? ""

    expect(body).toMatch(
      /^\n<aside class="hub-sidebar" id="hub-sidebar"[\s\S]*<\/aside>\n<main class="hub-stage">\n<div class="room-grid">[\s\S]*<\/main>\n<dialog class="stop-hub-dialog"[\s\S]*<\/dialog>\n<dialog class="room-dialog add-room-dialog"[\s\S]*<\/dialog>\n<dialog class="room-dialog room-confirm-dialog"[\s\S]*<\/dialog>\n$/,
    )
  })

  describe("部屋の操作のダイアログ", () => {
    function dialogOf(html: string, className: string): string {
      return (
        new RegExp(`<dialog class="room-dialog ${className}"[\\s\\S]*?</dialog>`).exec(html)?.[0] ??
        ""
      )
    }

    test("部屋の確認は、押すボタンが左でキャンセルが右にあり、初めのフォーカスをキャンセルに置き、記録が残ることを伝える", () => {
      const dialog = dialogOf(buildRoomGridHtml([room()], PAGE), "room-confirm-dialog")

      expect(dialog).toContain(
        `<div class="room-dialog-actions"><button type="button" class="room-confirm-ok"></button><button type="button" class="room-confirm-cancel" autofocus>キャンセル</button></div>`,
      )
      expect(dialog).toContain(
        "会話の記録は残る。同じ作業ツリーで起こし直した部屋の「セッション」の一覧から続きを開ける。作業ツリーは消さない。",
      )
    })

    test("部屋の無い作業ツリーは、名前と ~ にしたパスとブランチの選択肢で、最初の作業ツリーを選んだ形で開く", () => {
      const html = buildRoomGridHtml([room()], {
        ...PAGE,
        addRoom: {
          worktrees: [{ path: `${HOME}/作業-7`, branch: "作業-7" }, { path: "/架空/切り離し" }],
          creations: [CREATION],
          home: HOME,
        },
      })
      const dialog = dialogOf(html, "add-room-dialog")
      const choices = [
        ...dialog.matchAll(
          /<input type="radio" name="worktree" value="([^"]+)"( checked)?><span class="add-room-choice-name">([^<]+)<\/span><span class="add-room-choice-detail">([^<]+)<\/span>/g,
        ),
      ].map((choice) => [choice[1], choice[2] !== undefined, choice[3], choice[4]])

      expect(choices).toEqual([
        [`${HOME}/作業-7`, true, "作業-7", "~/作業-7・ブランチ 作業-7"],
        ["/架空/切り離し", false, "切り離し", "/架空/切り離し"],
      ])
      expect(dialog).toContain(
        `<input type="radio" name="place" value="worktree" checked><span>部屋の無い作業ツリー（2）</span>`,
      )
      expect(dialog).toContain(
        `<label class="add-room-panel add-room-field" data-place="directory" hidden>`,
      )
    })

    test.each([
      [
        "部屋の無い作業ツリーがある",
        [{ path: "/架空/作業-7" }],
        [CREATION],
        "worktree",
        "部屋を起こす",
      ],
      [
        "部屋の無い作業ツリーが無く、作業ツリーを作れるリポジトリがある",
        [],
        [CREATION],
        "new",
        "作業ツリーを作って部屋を起こす",
      ],
      ["どちらも無い", [], [], "directory", "部屋を起こす"],
    ])(
      "%sなら、既定の場所を選んだ形で開き、ほかの枠を隠して、押すボタンの語を場所に合わせる",
      (_name, worktrees, creations, place, submit) => {
        const dialog = dialogOf(
          buildRoomGridHtml([room()], { ...PAGE, addRoom: { worktrees, creations, home: HOME } }),
          "add-room-dialog",
        )
        const places = [
          ...dialog.matchAll(/<input type="radio" name="place" value="(\w+)"( checked)?>/g),
        ].map((choice) => [choice[1], choice[2] !== undefined])
        const panels = [
          ...dialog.matchAll(/class="add-room-panel[^"]*" data-place="(\w+)"( hidden)?>/g),
        ].map((panel) => [panel[1], panel[2] === undefined])

        expect(places).toEqual(
          ["new", "worktree", "directory"].map((value) => [value, value === place]),
        )
        expect(panels).toEqual(
          ["new", "worktree", "directory"].map((value) => [value, value === place]),
        )
        expect(dialog).toContain(`<button type="submit" class="add-room-submit">${submit}</button>`)
      },
    )

    test("「新しい作業ツリー」の枠は、リポジトリ・名前と添え字・元にするブランチ・ブランチ名の欄と作る場所と依存の印を持ち、Orca か git かを書かない", () => {
      const dialog = dialogOf(
        buildRoomGridHtml([room()], {
          ...PAGE,
          addRoom: { worktrees: [], creations: [CREATION], home: HOME },
        }),
        "add-room-dialog",
      )
      const panel =
        /<div class="add-room-panel add-room-new" data-place="new">([\s\S]*?)<\/div>\n<div class="add-room-panel" data-place="worktree"/.exec(
          dialog,
        )?.[1] ?? ""

      expect(
        [...panel.matchAll(/<span class="add-room-label">([^<]+)<\/span>/g)].map(
          (label) => label[1],
        ),
      ).toEqual(["リポジトリ", "名前", "元にするブランチ", "ブランチ名"])
      expect(panel).toMatch(
        /<option value="~\/架空\/本体\/repo" selected[^>]*>架空のリポジトリ<\/option>/,
      )
      expect(panel).toContain(`<input type="text" name="name" value="repo-6"`)
      expect(panel).toContain(
        `<span class="add-room-hint" data-hint="name">今ある repo-2〜5 の次</span>`,
      )
      expect(panel).toContain(
        `<option value="main" selected>main</option><option value="release">release</option>`,
      )
      expect(panel).toContain(`<input type="text" name="branch" value="repo-6"`)
      expect(panel).toContain(
        `作る場所 <code class="add-room-where-path">~/架空/作業場/repo-6</code>`,
      )
      expect(panel).toContain(
        `<label class="add-room-install"><input type="checkbox" name="install" checked>`,
      )
      expect(dialog).not.toMatch(/orca/iu)
    })

    test("pnpm-lock.yaml の無いリポジトリでは依存の印を隠す", () => {
      const dialog = dialogOf(
        buildRoomGridHtml([room()], {
          ...PAGE,
          addRoom: { worktrees: [], creations: [{ ...CREATION, hasLockfile: false }], home: HOME },
        }),
        "add-room-dialog",
      )

      expect(dialog).toContain(`<label class="add-room-install" hidden>`)
    })

    test("script はページを組んだときの版と、鍵入りの操作の口のパスを持つ", () => {
      const script =
        /<script>([\s\S]*?)<\/script>/.exec(buildRoomGridHtml([room()], PAGE))?.[1] ?? ""

      expect(script).toContain("const pageRevision = 4;")
      expect(script).toContain(`"add":"/room-grid/add?t=${FAKE_GRID_KEY}"`)
      expect(script).toContain(`"createWorktree":"/room-grid/worktree-create?t=${FAKE_GRID_KEY}"`)
      expect(script).toContain(`"revision":"/room-grid/revision?t=${FAKE_GRID_KEY}"`)
    })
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

  test("頭に隠したままの答え待ちのボタンを置き、⌃⌥A・部屋から届く command・ボタンの押下が同じ移り方をし、digit だけの知らせは数字として読む", () => {
    const html = buildRoomGridHtml([room()], PAGE)
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ""

    expect(html).toMatch(/<button type="button" class="jump-awaiting"[^>]* hidden>/)
    expect(html).toContain("（⌃⌥A）")
    expect(script).toContain(`event.code === "KeyA" && event.ctrlKey && event.altKey`)
    expect(script).toContain("event.data.command === jumpAwaitingCommand")
    expect(script).toContain(`button.classList.contains("jump-awaiting")) jumpToAwaiting()`)
    expect(script).toContain(`input("jump", port)`)
    expect(script).toContain("const digit = event.data?.digit;")
    expect(script).toContain(JSON.stringify(GRID_KEY_MESSAGE_KIND))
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

  test("「元のタブへ」は外の部屋のマスにだけ出し、ハブが起こした部屋のマスには出さない", () => {
    const spawned = {
      kind: "spawned",
      child: { index: 1, pid: 101, cwd: "/架空/作業場", logPath: "/架空/hub-log/1.log" },
    } satisfies RoomOwner
    const html = buildRoomGridHtml(
      [room(), room({ port: 7328, name: "若草の間", url: "http://127.0.0.1:7328/" }, spawned)],
      { ...PAGE, bringToFrontHref: roomGridBringToFrontPath(FAKE_GRID_KEY) },
    )
    const cells = [
      ...html.matchAll(/<section class="room" data-port="(\d+)">\n<h2>([^\n]*)<\/h2>/g),
    ].map((cell) => [cell[1], cell[2]?.includes("room-bring-to-front")])

    expect(cells).toEqual([
      ["7327", true],
      ["7328", false],
    ])
  })

  test("起動中・失敗の行はマスを持たず、マスが0件なら並べる部屋が無いことを出す", () => {
    const html = buildRoomGridHtml(
      [
        {
          kind: "failed",
          index: 1,
          cwd: "/架空/作業ツリー",
          logPath: "/架空/hub-log/1.log",
          worktree: "作業ツリー",
          reason: "exited",
        },
      ],
      PAGE,
    )

    expect(html).not.toContain(`<section class="room"`)
    expect(html).toContain("並べる部屋が無い")
    expect(html).toContain(`<li class="sidebar-row" data-kind="failed" data-child="1">`)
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
    expect(html.replaceAll(/<dialog[\s\S]*?<\/dialog>/g, "")).not.toContain(`type="radio"`)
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
