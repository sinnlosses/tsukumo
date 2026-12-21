// ハブのページを、ハブのサーバの代わりに `globalThis.fetch` の代役を置いて描く。

import { fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import type { HubSnapshot } from "../../../../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import { Hub } from "../../../../../src/browser/components/page/hub/hub.tsx"
import { queryClientWrapper } from "../../../query-client.tsx"

const HUB_KEY = "fakegridkey0000111122223333444455"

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
  window.history.replaceState(null, "", `/room-grid/next?t=${HUB_KEY}`)
  vi.stubGlobal("fetch", fetchStub)
})

afterEach(() => {
  fetchStub.mockClear()
  vi.unstubAllGlobals()
})

async function renderHub(): Promise<readonly HTMLElement[]> {
  render(<Hub />, { wrapper: queryClientWrapper() })
  return screen.findAllByRole("region")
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
    expect(
      within(screen.getByRole("region", { name: "room-2" })).getByText("alpha-2"),
    ).toBeDefined()
  })

  test("全面に広げると選んだマスだけが見え、一覧に戻ると格子に戻る。部屋のページは描き直さない", async () => {
    const cells = await renderHub()
    const second = screen.getByRole("region", { name: "room-2" })
    const frame = second.querySelector("iframe")

    fireEvent.click(within(second).getByRole("button", { name: "全面に広げる" }))

    expect(cells.map((cell) => cell.dataset.shown)).toEqual(["behind", "full", "behind"])
    expect(screen.queryAllByRole("button", { name: "全面に広げる" })).toHaveLength(0)

    fireEvent.click(within(second).getByRole("button", { name: "一覧に戻る" }))

    expect(cells.map((cell) => cell.dataset.shown)).toEqual(["grid", "grid", "grid"])
    expect(screen.getByRole("region", { name: "room-2" }).querySelector("iframe")).toBe(frame)
  })

  test("元のタブへは外の部屋だけに出し、前に出せなかった理由をそのマスに添える", async () => {
    await renderHub()
    const spawned = screen.getByRole("region", { name: "room-1" })
    const external = screen.getByRole("region", { name: "room-3" })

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
