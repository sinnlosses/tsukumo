// ハブのページを、ハブのサーバの代わりに `globalThis.fetch` の代役を置いて描く。

import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import type { HubSnapshot } from "../../../../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import { Hub } from "../../../../../src/browser/components/page/hub/hub.tsx"
import {
  GRID_DIGEST_REQUEST_MESSAGE_KIND,
  GRID_KEY_MESSAGE_KIND,
  GRID_ROOM_EXPANDED_MESSAGE_KIND,
  GRID_ROOM_READY_MESSAGE_KIND,
  GRID_ROOM_STATUS_MESSAGE_KIND,
  GRID_TOGGLE_MESSAGE_KIND,
} from "../../../../../src/browser/lib/grid-key.ts"
import { queryClientWrapper } from "../../../query-client.tsx"

const HUB_KEY = "fakegridkey0000111122223333444455"

const VIEW_KEY = "tsukumo-hub-view"
const STATUSES_KEY = "tsukumo-hub-room-statuses"

function fakeRoom(number: number, port: number, external: boolean): HubSnapshot["rooms"][number] {
  return {
    number,
    port,
    name: `room-${String(number)}`,
    url: `http://127.0.0.1:${String(port)}/?t=fake-room-token-${String(number)}`,
    place: number === 2 ? "alpha-2" : "",
    detail: `架空の部屋 ${String(number)}`,
    owner: external ? { kind: "external" } : { kind: "spawned", child: number, worktree: "x" },
  }
}

const SNAPSHOT: HubSnapshot = {
  revision: 1,
  canBringToFront: true,
  listWidth: 320,
  stopAllRoomPorts: [],
  rooms: [fakeRoom(1, 7401, false), fakeRoom(2, 7402, false), fakeRoom(3, 7403, true)],
  groups: [],
  addRoom: { worktrees: [], creations: [] },
}

const fetchStub = vi.fn<typeof fetch>((input) =>
  Promise.resolve(
    String(input).startsWith("/room-grid/snapshot?")
      ? Response.json(SNAPSHOT)
      : new Response("そのタブは見つからなかった\n", { status: 404 }),
  ),
)

beforeEach(() => {
  window.history.replaceState(null, "", `/room-grid?t=${HUB_KEY}`)
  vi.stubGlobal("fetch", fetchStub)
  sessionStorage.clear()
  document.title = "tsukumo-hub"
})

afterEach(() => {
  fetchStub.mockClear()
  vi.unstubAllGlobals()
})

async function renderHub(): Promise<readonly HTMLElement[]> {
  render(<Hub />, { wrapper: queryClientWrapper() })
  return screen.findAllByRole("region")
}

function cellOf(name: string): HTMLElement {
  return screen.getByRole("region", { name })
}

function frameOf(name: string): HTMLIFrameElement {
  const frame = cellOf(name).querySelector("iframe")
  if (frame === null) {
    throw new Error(`${name} のマスに iframe が無い`)
  }
  return frame
}

const roomWindows = new WeakMap<HTMLIFrameElement, MessagePort>()

/**
 * happy-dom は iframe のページを読まず `contentWindow` が無いので、部屋の窓の代わりに送り主になれる口を置く。
 * 部屋へ送った知らせはその口の `postMessage` に残る。
 */
function roomWindowOf(name: string): MessagePort {
  const frame = frameOf(name)
  const existing = roomWindows.get(frame)
  if (existing !== undefined) {
    return existing
  }
  const { port1 } = new MessageChannel()
  vi.spyOn(port1, "postMessage").mockImplementation(() => undefined)
  Object.defineProperty(frame, "contentWindow", { configurable: true, value: port1 })
  roomWindows.set(frame, port1)
  return port1
}

function shownOf(cells: readonly HTMLElement[]): readonly (string | undefined)[] {
  return cells.map((cell) => cell.dataset.shown)
}

function sendFrom(source: MessageEventSource | null, data: unknown): void {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { source, data }))
  })
}

function sendFromRoom(name: string, data: unknown): void {
  sendFrom(roomWindowOf(name), data)
}

function press(code: string, modifiers: Partial<KeyboardEventInit> = {}): void {
  fireEvent.keyDown(window, { code, ...modifiers })
}

describe("Hub", () => {
  test("部屋を番号の順にマスへ並べ、マスの中に部屋のページを描く", async () => {
    const cells = await renderHub()

    expect(cells.map((cell) => cell.getAttribute("aria-label"))).toEqual([
      "room-1",
      "room-2",
      "room-3",
    ])
    expect(cells.map((cell) => cell.querySelector("iframe")?.getAttribute("src"))).toEqual(
      SNAPSHOT.rooms.map((room) => room.url),
    )
    expect(within(cellOf("room-2")).getByText("alpha-2")).toBeDefined()
  })

  test("開くと一覧で選んだマスだけが見え、全面に広げて一覧に戻れる。部屋のページは描き直さない", async () => {
    const cells = await renderHub()
    const frame = frameOf("room-2")

    fireEvent.click(within(cellOf("room-2")).getByRole("button", { name: "開く" }))
    expect(shownOf(cells)).toEqual(["behind", "list", "behind"])
    expect(within(cellOf("room-2")).queryByRole("heading")).toBeNull()
    expect(within(cellOf("room-2")).queryByText("alpha-2")).toBeNull()

    fireEvent.click(within(cellOf("room-2")).getByRole("button", { name: "全面に広げる" }))
    expect(shownOf(cells)).toEqual(["behind", "full", "behind"])
    expect(within(cellOf("room-2")).queryByRole("heading")).toBeNull()
    expect(within(cellOf("room-2")).queryByText("alpha-2")).toBeNull()

    fireEvent.click(within(cellOf("room-2")).getByRole("button", { name: "一覧に戻る" }))
    expect(shownOf(cells)).toEqual(["behind", "list", "behind"])
    expect(frameOf("room-2")).toBe(frame)
  })

  test("格子の部屋の名前を押すと、その部屋を開いた一覧になる", async () => {
    const cells = await renderHub()

    fireEvent.click(within(cellOf("room-2")).getByRole("button", { name: "room-2 alpha-2" }))

    expect(shownOf(cells)).toEqual(["behind", "list", "behind"])
  })

  test("元のタブへは外の部屋だけに出し、前に出せなかった理由をそのマスに添える", async () => {
    await renderHub()
    const spawned = cellOf("room-1")
    const external = cellOf("room-3")

    expect(within(spawned).queryByRole("button", { name: "元のタブへ" })).toBeNull()
    fireEvent.click(within(external).getByRole("button", { name: "元のタブへ" }))

    const reason = await within(external).findByText("そのタブは見つからなかった")
    expect(reason.closest('[role="status"]')).not.toBeNull()
    expect(fetchStub).toHaveBeenLastCalledWith(`/room-grid/bring-to-front?t=${HUB_KEY}&port=7403`, {
      method: "POST",
    })
  })

  test("表示の形を読めなかったら理由を出す", async () => {
    fetchStub.mockResolvedValueOnce(new Response("forbidden\n", { status: 403 }))

    render(<Hub />, { wrapper: queryClientWrapper() })

    expect(await screen.findByText("部屋の並びを読めなかった（403）")).toBeDefined()
  })
})

describe("Hub のキー", () => {
  test("⌃⌥n で部屋を開き、同じ n か ⌃⌥0 で格子へ戻る", async () => {
    const cells = await renderHub()
    const ctrlOption = { ctrlKey: true, altKey: true }

    press("Digit3", ctrlOption)
    expect(shownOf(cells)).toEqual(["behind", "behind", "list"])

    press("Digit3", ctrlOption)
    expect(shownOf(cells)).toEqual(["grid", "grid", "grid"])

    press("Digit1", ctrlOption)
    press("Digit0", ctrlOption)
    expect(shownOf(cells)).toEqual(["grid", "grid", "grid"])
  })

  test("修飾キーなしの数字は格子のあいだだけ部屋を開く", async () => {
    const cells = await renderHub()

    press("Digit2")
    expect(shownOf(cells)).toEqual(["behind", "list", "behind"])

    press("Digit1")
    expect(shownOf(cells)).toEqual(["behind", "list", "behind"])
  })

  test("⌥ の2度押しで格子と選んだ部屋の一覧を行き来する", async () => {
    const cells = await renderHub()

    press("AltLeft", { altKey: true })
    press("AltLeft", { altKey: true })
    expect(shownOf(cells)).toEqual(["list", "behind", "behind"])

    press("AltLeft", { altKey: true })
    press("AltLeft", { altKey: true })
    expect(shownOf(cells)).toEqual(["grid", "grid", "grid"])
  })

  test("⌃⌥A で次の答え待ちの部屋を開く", async () => {
    const cells = await renderHub()
    sendFromRoom("room-3", { kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "awaiting-answer" })

    press("KeyA", { ctrlKey: true, altKey: true })

    expect(shownOf(cells)).toEqual(["behind", "behind", "list"])
  })
})

describe("Hub の部屋からの知らせ", () => {
  test("送り主が自分の iframe でない知らせは捨てる", async () => {
    const cells = await renderHub()
    const stranger = new MessageChannel().port1

    sendFrom(stranger, { kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "awaiting-answer" })
    sendFrom(stranger, { kind: GRID_KEY_MESSAGE_KIND, digit: 2 })
    sendFrom(null, { kind: GRID_KEY_MESSAGE_KIND, digit: 2 })

    expect(document.title).toBe("tsukumo-hub")
    expect(shownOf(cells)).toEqual(["grid", "grid", "grid"])
  })

  test("部屋の答え待ちの数をタブの題に出す", async () => {
    await renderHub()

    sendFromRoom("room-1", { kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "awaiting-answer" })
    sendFromRoom("room-2", { kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "awaiting-answer" })
    expect(document.title).toBe("? 2 · tsukumo-hub")

    sendFromRoom("room-1", { kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "working" })
    expect(document.title).toBe("? 1 · tsukumo-hub")
  })

  test("部屋で打ったキーと ⌥⌥ を、送り主の部屋への入力にする", async () => {
    const cells = await renderHub()

    sendFromRoom("room-1", { kind: GRID_KEY_MESSAGE_KIND, digit: 3 })
    expect(shownOf(cells)).toEqual(["behind", "behind", "list"])

    sendFromRoom("room-3", { kind: GRID_TOGGLE_MESSAGE_KIND })
    expect(shownOf(cells)).toEqual(["grid", "grid", "grid"])
  })

  test("準備を送ってきた部屋に様子を求め、開くとフォーカスを移して開いた知らせを送る", async () => {
    await renderHub()
    const posted = vi.mocked(roomWindowOf("room-2").postMessage)

    sendFromRoom("room-2", { kind: GRID_ROOM_READY_MESSAGE_KIND })
    expect(posted).toHaveBeenLastCalledWith(
      { kind: GRID_DIGEST_REQUEST_MESSAGE_KIND },
      "http://127.0.0.1:7402",
    )

    press("Digit2", { ctrlKey: true, altKey: true })

    expect(posted).toHaveBeenLastCalledWith(
      { kind: GRID_ROOM_EXPANDED_MESSAGE_KIND },
      "http://127.0.0.1:7402",
    )
    expect(document.activeElement).toBe(frameOf("room-2"))
  })

  test("準備を送ってこない部屋を開いても、フォーカスは格子のページに残す", async () => {
    await renderHub()
    const posted = vi.mocked(roomWindowOf("room-2").postMessage)

    press("Digit2", { ctrlKey: true, altKey: true })

    expect(posted).not.toHaveBeenCalled()
    expect(document.activeElement).not.toBe(frameOf("room-2"))
  })
})

describe("Hub のブラウザの覚え", () => {
  test("ブラウザに覚えた表示と状態の語を、同じ鍵から読んで戻す", async () => {
    sessionStorage.setItem(VIEW_KEY, JSON.stringify({ view: "full", port: 7402 }))
    sessionStorage.setItem(
      STATUSES_KEY,
      JSON.stringify({ "7403": { status: "awaiting-answer", endedWhileCollapsed: false } }),
    )

    const cells = await renderHub()

    expect(shownOf(cells)).toEqual(["behind", "full", "behind"])
    expect(document.title).toBe("? 1 · tsukumo-hub")
  })

  test("表示と状態の語を覚え、開き直すと戻る", async () => {
    const first = render(<Hub />, { wrapper: queryClientWrapper() })
    await screen.findAllByRole("region")
    press("Digit3", { ctrlKey: true, altKey: true })
    sendFromRoom("room-1", { kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "awaiting-answer" })

    expect(JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? "null")).toEqual({
      view: "list",
      port: 7403,
    })
    expect(JSON.parse(sessionStorage.getItem(STATUSES_KEY) ?? "null")).toEqual({
      "7401": { status: "awaiting-answer", endedWhileCollapsed: false },
    })

    first.unmount()
    document.title = "tsukumo-hub"
    const cells = await renderHub()

    expect(shownOf(cells)).toEqual(["behind", "behind", "list"])
    expect(document.title).toBe("? 1 · tsukumo-hub")
  })
})
