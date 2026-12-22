// ハブのページが表示の形を読む要求を、`globalThis.fetch` の代役で受けて検証する。サーバは起こさない。

import { afterEach, describe, expect, test, vi } from "vitest"
import { ZodError } from "zod"

import type { HubSnapshot } from "../../../../../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import { fetchHubSnapshot } from "../../../../../../src/browser/components/page/hub/stores/hub-request.ts"

const PAGE_URL = "http://127.0.0.1:51234/room-grid?t=fakegridkey0000111122223333444455"

const SNAPSHOT: HubSnapshot = {
  revision: 1,
  canBringToFront: false,
  listWidth: 320,
  stopAllRoomPorts: [],
  rooms: [],
  groups: [],
  addRoom: { worktrees: [], creations: [] },
}

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubFetch(body: unknown, status = 200) {
  const fetchStub = vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })))
  vi.stubGlobal("fetch", fetchStub)
  return fetchStub
}

describe("fetchHubSnapshot", () => {
  test("ページの URL の鍵を付けて表示の形の口を読み、受けた形を返す", async () => {
    const fetchStub = stubFetch(SNAPSHOT)

    await expect(fetchHubSnapshot(PAGE_URL)).resolves.toEqual(SNAPSHOT)
    expect(fetchStub.mock.calls[0]?.at(0)).toBe(
      "/room-grid/snapshot?t=fakegridkey0000111122223333444455",
    )
  })

  test("形の違う JSON は境界で reject する", async () => {
    stubFetch({ ...SNAPSHOT, rooms: [{ port: "7327" }] })

    await expect(fetchHubSnapshot(PAGE_URL)).rejects.toBeInstanceOf(ZodError)
  })

  test("断られたら状態コードを理由に添えて reject する", async () => {
    stubFetch("forbidden", 403)

    await expect(fetchHubSnapshot(PAGE_URL)).rejects.toThrow("403")
  })
})
