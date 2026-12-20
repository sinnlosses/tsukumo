// ハブのサーバを実際に待ち受けさせ、口ごとの答えと受け手の呼ばれ方を見る。

import type { Server } from "node:http"
import { join } from "node:path"

import { afterEach, describe, expect, test, vi } from "vitest"

import { createHubServer, listen } from "../../../scripts/hub/hub-server.ts"
import type { ReopenRequest } from "../../../scripts/hub/reopen-hub.ts"
import {
  roomGridPath,
  roomGridReopenPath,
  roomGridStopAllPath,
} from "../../../scripts/hub/room-grid.ts"
import type { Host } from "../../../src/server/host/core/host.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"

const HOST = {
  showView: () => Promise.resolve({ kind: "failed", reason: "架空のホスト" }),
  openFile: () => Promise.resolve({ kind: "ok" }),
} satisfies Host

const dir = useTempDir("hub-server")
const servers: Server[] = []

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise((resolve) => {
          server.closeAllConnections()
          server.close(resolve)
        }),
    ),
  )
})

async function startHub(options: { readonly stopping: boolean }): Promise<{
  readonly origin: string
  readonly reopened: readonly ReopenRequest[]
  readonly stopAllCount: () => number
}> {
  const reopened: ReopenRequest[] = []
  let stopAllCount = 0
  const server = createHubServer({
    page: () => ({
      key: FAKE_GRID_KEY,
      source: { kind: "spawned", children: [] },
      host: HOST,
      children: [],
    }),
    isStopping: () => options.stopping,
    onReopen: (request) => {
      reopened.push(request)
      return Promise.resolve()
    },
    onStopAll: () => {
      stopAllCount += 1
      return Promise.resolve()
    },
  })
  servers.push(server)
  const port = await listen(server)
  return {
    origin: `http://127.0.0.1:${String(port)}`,
    reopened,
    stopAllCount: () => stopAllCount,
  }
}

function postReopen(origin: string, body: unknown): Promise<Response> {
  return fetch(new URL(roomGridReopenPath(FAKE_GRID_KEY), origin), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
}

describe("打ち直しの口", () => {
  test("通った頼みは 202 を返してから、受け手に cwd と count を渡す", async () => {
    const hub = await startHub({ stopping: false })

    const response = await postReopen(hub.origin, { cwd: dir(), count: 2 })

    expect(response.status).toBe(202)
    await vi.waitFor(() => {
      expect(hub.reopened).toEqual([{ cwd: dir(), count: 2 }])
    })
  })

  test.each([
    ["実在しない cwd", () => ({ cwd: join(dir(), "無い") })],
    ["相対パスの cwd", () => ({ cwd: "." })],
    ["範囲の外の count", () => ({ cwd: dir(), count: 0 })],
  ])("%s は 400 で、受け手を呼ばない", async (_name, body) => {
    const hub = await startHub({ stopping: false })

    const response = await postReopen(hub.origin, body())

    expect(response.status).toBe(400)
    expect(hub.reopened).toEqual([])
  })

  test("止めている最中は 503 で、受け手を呼ばない", async () => {
    const hub = await startHub({ stopping: true })

    const response = await postReopen(hub.origin, { cwd: dir() })

    expect(response.status).toBe(503)
    expect(hub.reopened).toEqual([])
  })
})

describe("格子のページ", () => {
  test("リファラを送らせない方針で返す", async () => {
    const hub = await startHub({ stopping: false })

    const response = await fetch(new URL(roomGridPath(FAKE_GRID_KEY), hub.origin))

    expect(response.status).toBe(200)
    expect(response.headers.get("referrer-policy")).toBe("no-referrer")
  })
})

describe("全部止めて終わるの口", () => {
  function postStopAll(hubOrigin: string, origin: string): Promise<Response> {
    return fetch(new URL(roomGridStopAllPath(FAKE_GRID_KEY), hubOrigin), {
      method: "POST",
      headers: { origin },
    })
  }

  test("部屋のオリジンからは 403 で、受け手を呼ばない", async () => {
    const hub = await startHub({ stopping: false })

    const response = await postStopAll(hub.origin, "http://127.0.0.1:7327")

    expect(response.status).toBe(403)
    expect(hub.stopAllCount()).toBe(0)
  })

  test("ハブのオリジンからは 202 を返してから受け手を呼ぶ", async () => {
    const hub = await startHub({ stopping: false })

    const response = await postStopAll(hub.origin, hub.origin)

    expect(response.status).toBe(202)
    await vi.waitFor(() => {
      expect(hub.stopAllCount()).toBe(1)
    })
  })
})
