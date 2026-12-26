// ハブのページのサイドバーを、ハブのサーバの代わりに `globalThis.fetch` の代役を置いて描く。

import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import type { HubSnapshot } from "../../../../../../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import { Hub } from "../../../../../../../src/browser/components/page/hub/hub.tsx"
import {
  GRID_ROOM_DIGEST_MESSAGE_KIND,
  GRID_ROOM_READY_MESSAGE_KIND,
} from "../../../../../../../src/browser/lib/grid-key.ts"
import { queryClientWrapper } from "../../../../../query-client.tsx"

const STATUSES_KEY = "tsukumo-hub-room-statuses"

function fakeWorktree(name: string): {
  readonly path: string
  readonly name: string
  readonly place: string
  readonly removal: "none"
} {
  return { path: `/fake/home/${name}`, name, place: `~/${name}`, removal: "none" }
}

function fakeRoom(number: number, port: number, external: boolean): HubSnapshot["rooms"][number] {
  return {
    number,
    port,
    name: `room-${String(number)}`,
    url: `http://127.0.0.1:${String(port)}/?t=fake-room-token-${String(number)}`,
    place: "",
    detail: `架空の部屋 ${String(number)}`,
    owner: external ? { kind: "external" } : { kind: "spawned", child: number, worktree: "x" },
  }
}

const SNAPSHOT: HubSnapshot = {
  revision: 1,
  canBringToFront: false,
  listWidth: 320,
  stopAllRoomPorts: [],
  rooms: [fakeRoom(1, 7401, false), fakeRoom(2, 7402, false), fakeRoom(3, 7403, true)],
  groups: [
    {
      heading: { kind: "repository", name: "fake-repo", path: "/fake/home/fake-repo" },
      roomCount: 2,
      rows: [
        { kind: "room", port: 7401 },
        { kind: "lane", task: "X-7", name: "lane-x-7", path: "/fake/lane-x-7", leftover: true },
        { kind: "room", port: 7402 },
        { kind: "roomless", worktree: fakeWorktree("fake-free"), branch: "topic" },
        {
          kind: "starting",
          child: 4,
          name: "fake-starting",
          cwd: "/fake/home/fake-starting",
          note: "部屋を起こしている",
        },
        {
          kind: "failed",
          child: 5,
          name: "fake-failed",
          cwd: "/fake/home/fake-failed",
          label: "起動に失敗",
          note: "途中で止まった",
          restartable: true,
        },
      ],
    },
    { heading: { kind: "other" }, roomCount: 1, rows: [{ kind: "room", port: 7403 }] },
  ],
  addRoom: { worktrees: [], creations: [] },
}

type WorktreeReply = { readonly kind: "ok"; readonly text: string } | { readonly kind: "failed" }

let snapshotReply: HubSnapshot = SNAPSHOT
let worktreeReply: WorktreeReply = { kind: "ok", text: "+3 −1 · 未コミット 2" }

const fetchStub = vi.fn<typeof fetch>((input) => {
  const url = String(input)
  if (url.startsWith("/room-grid/snapshot?")) {
    return Promise.resolve(Response.json(snapshotReply))
  }
  if (url.startsWith("/room-grid/worktree-states?")) {
    return Promise.resolve(
      worktreeReply.kind === "ok"
        ? Response.json({
            states: [{ path: "/fake/home/fake-free", kind: "ok", text: worktreeReply.text }],
          })
        : new Response("読めなかった\n", { status: 500 }),
    )
  }
  return Promise.resolve(new Response("見つからなかった\n", { status: 404 }))
})

beforeEach(() => {
  window.history.replaceState(null, "", "/room-grid?t=fakegridkey0000111122223333444455")
  vi.stubGlobal("fetch", fetchStub)
  sessionStorage.clear()
  localStorage.clear()
  snapshotReply = SNAPSHOT
  worktreeReply = { kind: "ok", text: "+3 −1 · 未コミット 2" }
})

afterEach(() => {
  fetchStub.mockClear()
  vi.unstubAllGlobals()
})

async function renderSidebar(): Promise<HTMLElement> {
  render(<Hub />, { wrapper: queryClientWrapper() })
  return screen.findByRole("complementary", { name: "部屋" })
}

function groupOf(sidebar: HTMLElement, name: string): HTMLElement {
  return within(sidebar).getByRole("region", { name })
}

function cellOf(name: string): HTMLElement {
  const cell = screen
    .getAllByRole("region", { name })
    .find((region) => region.querySelector("iframe") !== null)
  if (cell === undefined) {
    throw new Error(`${name} のマスが無い`)
  }
  return cell
}

/** 部屋の行の押せる本体。同じ名前を含む ⋯ の口は押された状態を持たないので外れる。 */
function roomRowOf(sidebar: HTMLElement, name: string): HTMLElement {
  return (
    within(sidebar)
      .getAllByRole("button", { name: new RegExp(name) })
      .find((button) => button.hasAttribute("aria-pressed")) ?? missing(`${name} の行`)
  )
}

function rowFrameOf(body: HTMLElement): HTMLElement {
  return body.closest<HTMLElement>("[data-status]") ?? missing("行の器")
}

/** 部屋のマスの iframe の窓を MessagePort に置き換え、その部屋から届く知らせの送り主にする。 */
function frameWindowOf(name: string): MessagePort {
  const { port1 } = new MessageChannel()
  vi.spyOn(port1, "postMessage").mockImplementation(() => undefined)
  Object.defineProperty(cellOf(name).querySelector("iframe"), "contentWindow", {
    configurable: true,
    value: port1,
  })
  return port1
}

function missing(what: string): never {
  throw new Error(`${what}が無い`)
}

function snapshotFetchCount(): number {
  return fetchStub.mock.calls.filter(([input]) => String(input).startsWith("/room-grid/snapshot?"))
    .length
}

describe("HubSidebar", () => {
  test("頭は印と格子｜一覧と「＋」「↻」を並べ、答え待ちの部屋が無いあいだは答え待ちのボタンを出さない", async () => {
    const sidebar = await renderSidebar()

    expect(within(sidebar).getByRole("img", { name: "tsukumo-hub" })).toBeDefined()
    expect(within(sidebar).getByRole("radio", { name: "格子" }).getAttribute("aria-checked")).toBe(
      "true",
    )
    expect(within(sidebar).getByRole("button", { name: "部屋を追加" })).toBeDefined()
    expect(within(sidebar).queryByRole("button", { name: /答え待ち/ })).toBeNull()
  })

  test("答え待ちのボタンは数を出し、押すとその部屋を一覧で開く", async () => {
    sessionStorage.setItem(
      STATUSES_KEY,
      JSON.stringify({ "7402": { status: "awaiting-answer", endedWhileCollapsed: false } }),
    )
    const sidebar = await renderSidebar()

    fireEvent.click(within(sidebar).getByRole("button", { name: "答え待ち 1" }))

    expect(cellOf("room-2").dataset.shown).toBe("list")
  })

  test("格子｜一覧で一覧へ移り、部屋が0件なら格子｜一覧を出さない", async () => {
    const sidebar = await renderSidebar()

    fireEvent.click(within(sidebar).getByRole("radio", { name: "一覧" }))
    expect(cellOf("room-1").dataset.shown).toBe("list")

    snapshotReply = { ...SNAPSHOT, rooms: [], groups: [] }
    fireEvent.click(within(sidebar).getByRole("button", { name: "再読み込み" }))
    await vi.waitFor(() => {
      expect(within(sidebar).queryByRole("radiogroup", { name: "表示" })).toBeNull()
    })
  })

  test("「↻」は部屋の並びを読み直す", async () => {
    const sidebar = await renderSidebar()
    const before = snapshotFetchCount()

    fireEvent.click(within(sidebar).getByRole("button", { name: "再読み込み" }))

    await vi.waitFor(() => {
      expect(snapshotFetchCount()).toBe(before + 1)
    })
  })

  test("群の見出しはリポジトリの名前と部屋の数を出し、パスは title で読む。ほかのディレクトリは「＋」を持たない", async () => {
    const sidebar = await renderSidebar()
    const repository = groupOf(sidebar, "fake-repo")
    const heading = within(repository).getByRole("heading", { level: 2 })

    expect(heading.getAttribute("title")).toBe("/fake/home/fake-repo")
    expect(within(heading).getByText("2部屋")).toBeDefined()
    expect(
      within(heading).getByRole("button", { name: "fake-repoに作業ツリーを作る" }),
    ).toBeDefined()
    expect(
      within(groupOf(sidebar, "ほかのディレクトリ")).queryByRole("button", { name: /作業ツリー/ }),
    ).toBeNull()
  })

  test("部屋の行は番号と名前を出し、押すとその部屋を一覧で開いて押された状態になる", async () => {
    const sidebar = await renderSidebar()
    const row = roomRowOf(sidebar, "room-2")

    expect(row.getAttribute("aria-pressed")).toBe("false")
    fireEvent.click(row)

    expect(cellOf("room-2").dataset.shown).toBe("list")
    expect(row.getAttribute("aria-pressed")).toBe("true")
    expect(within(sidebar).getByRole("radio", { name: "一覧" }).getAttribute("aria-checked")).toBe(
      "true",
    )
  })

  test("部屋の行は覚えた状態の語を出し、行の器も同じ語を持つ。完了は開いていないあいだに届いたときだけ出す", async () => {
    sessionStorage.setItem(
      STATUSES_KEY,
      JSON.stringify({
        "7401": { status: "working", endedWhileCollapsed: false },
        "7402": { status: "done", endedWhileCollapsed: false },
        "7403": { status: "done", endedWhileCollapsed: true },
      }),
    )
    const sidebar = await renderSidebar()
    const hidden = rowFrameOf(roomRowOf(sidebar, "room-2"))
    const done = rowFrameOf(roomRowOf(sidebar, "room-3"))

    expect(rowFrameOf(roomRowOf(sidebar, "room-1")).textContent).toContain("作業中")
    expect(hidden.textContent).not.toContain("完了")
    expect(done.textContent).toContain("完了")
    expect(hidden.dataset.status).toBe("hidden")
    expect(done.dataset.status).toBe("done")
  })

  test("番号の札は中継が整うまで破線の印を持つ", async () => {
    const sidebar = await renderSidebar()
    const number = within(rowFrameOf(roomRowOf(sidebar, "room-1"))).getByText("1")
    expect(number.dataset.keyReady).toBe("false")

    const port = frameWindowOf("room-1")
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source: port,
          data: { kind: GRID_ROOM_READY_MESSAGE_KIND },
        }),
      )
    })

    expect(number.dataset.keyReady).toBe("true")
  })

  test("部屋から様子が届くと、行に顔とセリフを出す", async () => {
    const sidebar = await renderSidebar()
    fireEvent.click(roomRowOf(sidebar, "room-1"))

    const port = frameWindowOf("room-2")
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source: port,
          data: {
            kind: GRID_ROOM_DIGEST_MESSAGE_KIND,
            digest: {
              speaker: "架空の精霊",
              faceUrl: "http://127.0.0.1:7402/character/fake/face.png",
              progress: { kind: "none" },
              latestSpeech: "架空のセリフ",
            },
          },
        }),
      )
    })

    const row = rowFrameOf(roomRowOf(sidebar, "room-2"))
    expect(within(row).getByRole("img", { name: "架空の精霊" })).toBeDefined()
    expect(within(row).getByText("架空のセリフ")).toBeDefined()
  })

  test("起動中の行は名前・「起動中」・段の字を出し、押せる口は ⋯ だけ", async () => {
    const sidebar = await renderSidebar()
    const starting = within(sidebar).getByTitle("/fake/home/fake-starting")

    expect(within(starting).getByText("fake-starting")).toBeDefined()
    expect(within(starting).getByText("起動中")).toBeDefined()
    expect(within(starting).getByText("部屋を起こしている")).toBeDefined()
    expect(
      within(starting)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["fake-startingの操作"])
  })

  test("失敗の行は名前・状態の語・理由と「ログを開く」を出す", async () => {
    const sidebar = await renderSidebar()
    const failed = within(sidebar).getByTitle("/fake/home/fake-failed")

    expect(within(failed).getByText("fake-failed")).toBeDefined()
    expect(within(failed).getByText("起動に失敗")).toBeDefined()
    expect(within(failed).getByText("途中で止まった")).toBeDefined()
    expect(within(failed).getByRole("button", { name: "fake-failedのログを開く" })).toBeDefined()
  })

  test("部屋の無い作業ツリーの行は名前・「部屋なし」と枝・様子・「起こす」を出し、title にパスを入れる", async () => {
    const sidebar = await renderSidebar()
    const row = await within(sidebar).findByTitle("/fake/home/fake-free")

    expect(await within(row).findByText("+3 −1 · 未コミット 2")).toBeDefined()
    expect(within(row).getByText("fake-free")).toBeDefined()
    expect(within(row).getByText("部屋なし ・ topic")).toBeDefined()
    expect(within(row).getByRole("button", { name: "fake-freeで部屋を起こす" })).toBeDefined()
  })

  test("作業ツリーの様子を読めなかったら「読めない」と出す", async () => {
    worktreeReply = { kind: "failed" }
    const sidebar = await renderSidebar()

    expect(await within(sidebar).findByText("読めない")).toBeDefined()
  })

  test("レーンの行はタスクと作業ツリー名と持ち主を1行で出す", async () => {
    const sidebar = await renderSidebar()

    expect(within(sidebar).getByTitle("/fake/lane-x-7").textContent).toBe(
      "↳ X-7 lane-x-7・解放待ち・tw が管理",
    )
  })

  test("下端は起こした部屋と外の部屋の数を出す", async () => {
    const sidebar = await renderSidebar()

    expect(within(sidebar).getByText("起こした 2・外 1")).toBeDefined()
    expect(within(sidebar).getByRole("button", { name: "全部止めて終わる" })).toBeDefined()
  })

  test("幅のつまみは今の幅と可動域を読ませ、矢印キーで動かした幅を覚える", async () => {
    const sidebar = await renderSidebar()
    const resizer = within(sidebar).getByRole("separator", { name: "サイドバーの幅" })

    expect(resizer.getAttribute("aria-valuenow")).not.toBeNull()
    fireEvent.keyDown(resizer, { key: "Home" })

    expect(localStorage.getItem("tsukumo-hub-list-width")).toBe(
      resizer.getAttribute("aria-valuemin"),
    )
  })

  test("全面のあいだはサイドバーを隠す", async () => {
    const sidebar = await renderSidebar()

    fireEvent.click(roomRowOf(sidebar, "room-1"))
    fireEvent.click(within(cellOf("room-1")).getByRole("button", { name: "全面に広げる" }))

    expect(sidebar.hidden).toBe(true)
  })
})
