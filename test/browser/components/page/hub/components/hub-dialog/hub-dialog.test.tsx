// ハブのページの行の操作とダイアログを、ハブのサーバの代わりに `globalThis.fetch` の代役を置いて描く。

import { fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import type { HubWorktreeInspection } from "../../../../../../../src/browser/components/page/hub/domain/hub-operation.ts"
import type { HubSnapshot } from "../../../../../../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import { Hub } from "../../../../../../../src/browser/components/page/hub/hub.tsx"
import { queryClientWrapper } from "../../../../../query-client.tsx"

const HUB_KEY = "fakegridkey0000111122223333444455"
const STATUSES_KEY = "tsukumo-hub-room-statuses"

const FAKE_TREE = {
  path: "/fake/home/fake-tree",
  name: "fake-tree",
  place: "~/fake-tree",
  removal: "stop-and-remove",
} as const

const FREE = {
  path: "/fake/home/fake-free",
  name: "fake-free",
  place: "~/fake-free",
  removal: "remove",
} as const

function fakeRoom(number: number, external: boolean): HubSnapshot["rooms"][number] {
  const port = 7400 + number
  return {
    number,
    port,
    name: `room-${String(number)}`,
    url: `http://127.0.0.1:${String(port)}/?t=fake-room-token-${String(number)}`,
    place: "",
    detail: `架空の部屋 ${String(number)}`,
    owner: external
      ? { kind: "external" }
      : { kind: "spawned", child: number, worktree: "fake-tree" },
  }
}

const STARTING = {
  kind: "starting",
  child: 4,
  name: "fake-starting",
  cwd: "/fake/home/fake-starting",
  note: "部屋を起こしている",
} as const

const SNAPSHOT: HubSnapshot = {
  revision: 1,
  canBringToFront: false,
  listWidth: 320,
  stopAllRoomPorts: [7401, 7402],
  rooms: [fakeRoom(1, false), fakeRoom(2, false), fakeRoom(3, true)],
  groups: [
    {
      heading: { kind: "repository", name: "fake-repo", path: "/fake/home/fake-repo" },
      roomCount: 2,
      rows: [
        { kind: "room", port: 7401, worktree: FAKE_TREE },
        { kind: "room", port: 7402, worktree: FAKE_TREE },
        { kind: "roomless", worktree: FREE },
      ],
    },
    { heading: { kind: "other" }, roomCount: 1, rows: [{ kind: "room", port: 7403 }] },
  ],
  addRoom: {
    worktrees: [{ path: FREE.path, name: FREE.name, detail: "~/fake-free・ブランチ topic" }],
    creations: [
      {
        repository: { name: "fake-repo", path: "/fake/home/fake-repo" },
        name: "fake-repo-2",
        hint: "今ある fake-repo-1 の次",
        parent: "/fake/home/fake-repo-worktrees",
        branches: ["main", "origin/main"],
        hasLockfile: true,
      },
    ],
  },
}

const WITH_STARTING: HubSnapshot = {
  ...SNAPSHOT,
  groups: [
    {
      heading: { kind: "repository", name: "fake-repo", path: "/fake/home/fake-repo" },
      roomCount: 0,
      rows: [STARTING],
    },
  ],
}

const INSPECTION: HubWorktreeInspection = {
  rooms: [],
  rows: [{ mark: "ok", label: "未コミットの変更", detail: "無い" }],
  submit: "削除",
  discard: false,
  blocked: false,
  seen: { uncommittedDigest: "fake-digest", uncommittedCount: 0, roomChildren: [] },
}

type Reply = { readonly status: number; readonly text: string }

let snapshotReply: HubSnapshot = SNAPSHOT
let revisionReply = 1
let operationReplies = new Map<string, Reply>()

const fetchStub = vi.fn<typeof fetch>((input) => {
  const path = String(input).split("?")[0] ?? ""
  switch (path) {
    case "/room-grid/snapshot":
      return Promise.resolve(Response.json(snapshotReply))
    case "/room-grid/worktree-states":
      return Promise.resolve(Response.json({ states: [] }))
    case "/room-grid/revision":
      return Promise.resolve(Response.json({ revision: revisionReply }))
    case "/room-grid/worktree-inspect":
      return Promise.resolve(Response.json(INSPECTION))
    default: {
      const reply = operationReplies.get(path) ?? { status: 200, text: "" }
      return Promise.resolve(new Response(reply.text, { status: reply.status }))
    }
  }
})

beforeEach(() => {
  window.history.replaceState(null, "", `/room-grid?t=${HUB_KEY}`)
  vi.stubGlobal("fetch", fetchStub)
  sessionStorage.clear()
  localStorage.clear()
  snapshotReply = SNAPSHOT
  revisionReply = 1
  operationReplies = new Map()
})

afterEach(() => {
  fetchStub.mockClear()
  vi.unstubAllGlobals()
})

async function renderSidebar(): Promise<HTMLElement> {
  render(<Hub />, { wrapper: queryClientWrapper() })
  return screen.findByRole("complementary", { name: "部屋" })
}

/** 送った要求を、パスと子の番号のクエリと本文で並べる。読む口（GET）は外す。 */
function sentRequests(): readonly string[] {
  return fetchStub.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([input, init]) => {
      const url = new URL(String(input), "http://127.0.0.1")
      const child = url.searchParams.get("child")
      const body = typeof init?.body === "string" ? ` ${init.body}` : ""
      return `${url.pathname}${child === null ? "" : `?child=${child}`}${body}`
    })
}

function fetchCount(path: string): number {
  return fetchStub.mock.calls.filter(([input]) => String(input).startsWith(`${path}?`)).length
}

function frameOf(name: string): HTMLIFrameElement {
  const frame = screen
    .getAllByRole("region", { name })
    .map((region) => region.querySelector("iframe"))
    .find((found) => found !== null)
  if (frame === undefined || frame === null) {
    throw new Error(`${name} のマスに iframe が無い`)
  }
  return frame
}

/** ⋯ を押して開いたメニュー。閉じたメニューも DOM に残るので、押した ⋯ の `aria-controls` で引く。 */
function openMenu(sidebar: HTMLElement, trigger: string): HTMLElement {
  const button = within(sidebar).getByRole("button", { name: trigger })
  fireEvent.click(button)
  const menu = document.getElementById(button.getAttribute("aria-controls") ?? "")
  if (menu === null) {
    throw new Error(`${trigger} のメニューが無い`)
  }
  return menu
}

/** 項目の字。キーの添え字は最後のキー（部屋の番号）だけを ` [n]` で添える。修飾キーの字は環境で変わる。 */
function menuItemText(item: HTMLElement): string {
  const keys = [...item.querySelectorAll("kbd")].map((kbd) => kbd.textContent)
  const label = keys.reduce((text, key) => text.replace(key, ""), item.textContent)
  return keys.length === 0 ? label : `${label} [${keys.at(-1) ?? ""}]`
}

function chooseFromMenu(sidebar: HTMLElement, trigger: string, item: string): void {
  fireEvent.click(within(openMenu(sidebar, trigger)).getByRole("menuitem", { name: item }))
}

function storeStatus(port: number, status: string): void {
  sessionStorage.setItem(
    STATUSES_KEY,
    JSON.stringify({ [String(port)]: { status, endedWhileCollapsed: false } }),
  )
}

describe("行の ⋯ と操作", () => {
  test("ハブが起こした部屋の ⋯ は「部屋」と「作業ツリー」の組を出し、開くに ⌃⌥ の番号を添える", async () => {
    const sidebar = await renderSidebar()

    const menu = openMenu(sidebar, "room-2の操作")

    expect(
      within(menu)
        .getAllByRole("group")
        .map((group) => [
          group.getAttribute("aria-label"),
          ...within(group).getAllByRole("menuitem").map(menuItemText),
        ]),
    ).toEqual([
      ["部屋 room-2", "開く [2]", "起こし直す", "ログを開く", "部屋を止める…"],
      ["作業ツリー fake-tree", "部屋を止めて作業ツリーを削除…"],
    ])
  })

  test("動いていない部屋はすぐ止めて並びを読み直し、残る部屋の iframe は同じ要素のまま", async () => {
    const sidebar = await renderSidebar()
    const frame = frameOf("room-1")
    const before = fetchCount("/room-grid/snapshot")
    snapshotReply = { ...SNAPSHOT, rooms: SNAPSHOT.rooms.filter(({ port }) => port !== 7402) }

    chooseFromMenu(sidebar, "room-2の操作", "部屋を止める…")

    expect(sentRequests()).toEqual(["/room-grid/stop?child=2"])
    await vi.waitFor(() => {
      expect(screen.queryAllByRole("region", { name: "room-2" })).toEqual([])
    })
    expect(fetchCount("/room-grid/snapshot")).toBe(before + 1)
    expect(frameOf("room-1")).toBe(frame)
  })

  test("断られた操作は行の下に理由を出し、並びを読み直さない", async () => {
    operationReplies.set("/room-grid/restart", { status: 409, text: "もう止まっている\n" })
    const sidebar = await renderSidebar()
    const before = fetchCount("/room-grid/snapshot")

    chooseFromMenu(sidebar, "room-2の操作", "起こし直す")

    expect(await within(sidebar).findByText("もう止まっている")).toBeDefined()
    expect(fetchCount("/room-grid/snapshot")).toBe(before)
  })

  test("作業中の部屋を止める前に、注意の帯つきの確認を開いてキャンセルに焦点を置き、止めるで送る", async () => {
    storeStatus(7402, "working")
    const sidebar = await renderSidebar()

    chooseFromMenu(sidebar, "room-2の操作", "部屋を止める…")
    const dialog = screen.getByRole("dialog", { name: "room-2を止める" })

    expect(dialog.textContent).toContain("fake-tree で動いている部屋。")
    expect(dialog.textContent).toContain("作業の途中。止めると、いまの作業がそこで止まる。")
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "キャンセル" }))
    expect(sentRequests()).toEqual([])

    fireEvent.click(within(dialog).getByRole("button", { name: "止める" }))

    expect(sentRequests()).toEqual(["/room-grid/stop?child=2"])
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})

describe("部屋の追加", () => {
  test("頭の「＋」は部屋の無い作業ツリーを選んで開き、断られたら理由を出して開いたままにする", async () => {
    operationReplies.set("/room-grid/add", { status: 409, text: "もう部屋がある\n" })
    const sidebar = await renderSidebar()

    fireEvent.click(within(sidebar).getByRole("button", { name: "部屋を追加" }))
    const dialog = screen.getByRole("dialog", { name: "部屋を追加" })
    const worktreePlace = within(dialog).getByRole("radio", { name: "部屋の無い作業ツリー" })
    expect(worktreePlace.getAttribute("aria-checked")).toBe("true")
    expect(worktreePlace.getAttribute("data-count")).toBe("1")

    fireEvent.click(within(dialog).getByRole("button", { name: "部屋を起こす" }))

    expect((await within(dialog).findByRole("alert")).textContent).toBe("もう部屋がある")
    expect(sentRequests()).toEqual([
      `/room-grid/add ${JSON.stringify({ place: "worktree", path: FREE.path })}`,
    ])
  })

  test("群の「＋」はそのリポジトリの既定で新しい作業ツリーを開き、受けられたら閉じて読み直す", async () => {
    const sidebar = await renderSidebar()
    const before = fetchCount("/room-grid/snapshot")

    fireEvent.click(within(sidebar).getByRole("button", { name: "fake-repoに作業ツリーを作る" }))
    const dialog = screen.getByRole("dialog", { name: "部屋を追加" })
    const name = within(dialog).getByRole("textbox", { name: "名前" })
    expect(document.activeElement).toBe(name)

    fireEvent.change(name, { target: { value: "fix-x" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "作業ツリーを作って部屋を起こす" }))

    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(sentRequests()).toEqual([
      `/room-grid/worktree-create ${JSON.stringify({
        repository: "/fake/home/fake-repo",
        name: "fix-x",
        branch: "fix-x",
        base: "main",
        install: true,
      })}`,
    ])
    await vi.waitFor(() => {
      expect(fetchCount("/room-grid/snapshot")).toBe(before + 1)
    })
  })

  test("ダイアログを開いているあいだはハブのキーを受けない", async () => {
    const sidebar = await renderSidebar()

    fireEvent.click(within(sidebar).getByRole("button", { name: "部屋を追加" }))
    fireEvent.keyDown(window, { code: "Digit2" })

    expect(frameOf("room-2").closest<HTMLElement>("[data-shown]")?.dataset.shown).toBe("grid")
  })
})

describe("作業ツリーの削除", () => {
  test("開くと検査の表を出し、削除で見た印を送って、受けられたら閉じて読み直す", async () => {
    const sidebar = await renderSidebar()
    const before = fetchCount("/room-grid/snapshot")

    chooseFromMenu(sidebar, "fake-freeの操作", "作業ツリーを削除…")
    const dialog = screen.getByRole("dialog", { name: "作業ツリー fake-free を削除" })
    expect(await within(dialog).findByText("未コミットの変更")).toBeDefined()
    expect(within(dialog).getByText("部屋").nextElementSibling?.textContent).toBe("動いていない")

    fireEvent.click(within(dialog).getByRole("button", { name: "削除" }))

    await vi.waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull()
    })
    expect(sentRequests()).toEqual([
      `/room-grid/worktree-inspect ${JSON.stringify({ path: FREE.path })}`,
      `/room-grid/worktree-remove ${JSON.stringify({
        path: FREE.path,
        discard: false,
        seen: INSPECTION.seen,
      })}`,
    ])
    await vi.waitFor(() => {
      expect(fetchCount("/room-grid/snapshot")).toBe(before + 1)
    })
  })

  test("断られたら検査し直して理由を出し、開いたままにする", async () => {
    operationReplies.set("/room-grid/worktree-remove", {
      status: 409,
      text: "未コミットの変更が増えた\n",
    })
    const sidebar = await renderSidebar()

    chooseFromMenu(sidebar, "fake-freeの操作", "作業ツリーを削除…")
    const dialog = screen.getByRole("dialog", { name: "作業ツリー fake-free を削除" })
    fireEvent.click(await within(dialog).findByRole("button", { name: "削除" }))

    expect((await within(dialog).findByRole("alert")).textContent).toBe("未コミットの変更が増えた")
    await vi.waitFor(() => {
      expect(fetchCount("/room-grid/worktree-inspect")).toBe(2)
    })
  })
})

describe("全部止めて終わる", () => {
  test("止める部屋の数の確認を開き、受けられたら下端に閉じてよいと出す", async () => {
    const sidebar = await renderSidebar()

    fireEvent.click(within(sidebar).getByRole("button", { name: "全部止めて終わる" }))
    const dialog = screen.getByRole("dialog", { name: "全部止めて終わる" })
    expect(dialog.textContent).toContain(
      "ハブが起こした部屋 2 個を止めて、ハブを終える。そのうち作業中・答え待ちは 0 個。",
    )

    fireEvent.click(within(dialog).getByRole("button", { name: "全部止めて終わる" }))

    expect(await within(sidebar).findByText("止めた。このタブは閉じてよい")).toBeDefined()
    expect(sentRequests()).toEqual(["/room-grid/stop-all"])
  })
})

describe("版の見張り", () => {
  test("起動中の行が無いあいだは版を読まない", async () => {
    await renderSidebar()

    expect(fetchCount("/room-grid/revision")).toBe(0)
  })

  test("起動中の行があるあいだ版を読み、表示の形の版と違えば並びを読み直す", async () => {
    snapshotReply = WITH_STARTING
    revisionReply = 2
    await renderSidebar()
    const before = fetchCount("/room-grid/snapshot")
    snapshotReply = { ...SNAPSHOT, revision: 2 }

    await vi.waitFor(() => {
      expect(fetchCount("/room-grid/snapshot")).toBe(before + 1)
    })
    expect(fetchCount("/room-grid/revision")).toBe(1)
  })

  test("ダイアログを開いているあいだは版を読まず、閉じたら読み直す", async () => {
    snapshotReply = WITH_STARTING
    const sidebar = await renderSidebar()
    await vi.waitFor(() => {
      expect(fetchCount("/room-grid/revision")).toBe(1)
    })

    fireEvent.click(within(sidebar).getByRole("button", { name: "部屋を追加" }))
    await new Promise((resolve) => {
      setTimeout(resolve, 1_200)
    })
    expect(fetchCount("/room-grid/revision")).toBe(1)

    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }))
    await vi.waitFor(() => {
      expect(fetchCount("/room-grid/revision")).toBe(2)
    })
  })
})
