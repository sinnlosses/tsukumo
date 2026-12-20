// ハブのサーバを実際に待ち受けさせ、口ごとの答えと受け手の呼ばれ方を見る。

import type { Server } from "node:http"
import { join } from "node:path"

import { afterEach, describe, expect, test, vi } from "vitest"

import { createHubServer, listen } from "../../../scripts/hub/hub-server.ts"
import type { ReopenRequest } from "../../../scripts/hub/reopen-hub.ts"
import {
  CHILD_QUERY_NAME,
  hubRoutePath,
  roomGridPath,
  roomGridReopenPath,
  roomGridStopAllPath,
} from "../../../scripts/hub/room-grid.ts"
import type { HubChildState } from "../../../scripts/hub/room-slot.ts"
import type { RestartChildResult } from "../../../scripts/hub/spawn-children.ts"
import type { Host } from "../../../src/server/host/core/host.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const FAKE_GRID_KEY = "fakegridkey0000111122223333444455"
const ROOM_ORIGIN = "http://127.0.0.1:7327"
const LOG_PATH = "/架空/hub-log/1.log"
const FAILED_CHILD = {
  kind: "failed",
  index: 1,
  cwd: "/架空/作業場",
  logPath: LOG_PATH,
  reason: "exited",
} satisfies HubChildState

const HOST = {
  showView: () => Promise.resolve({ kind: "failed", reason: "架空のホスト" }),
  openFile: () => Promise.resolve({ kind: "failed", reason: "ホストが none なので開かない" }),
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

/** 持ち主と受け手が呼ばれた引数。 */
type HubCalls = {
  readonly reopened: ReopenRequest[]
  readonly started: string[]
  readonly stopped: number[]
  readonly restarted: number[]
  readonly stopAll: number[]
}

async function startHub(
  options: {
    readonly stopping?: boolean
    readonly states?: readonly HubChildState[]
    readonly restart?: RestartChildResult
  } = {},
): Promise<{ readonly origin: string; readonly calls: HubCalls }> {
  const calls: HubCalls = { reopened: [], started: [], stopped: [], restarted: [], stopAll: [] }
  const states = options.states ?? []
  const server = createHubServer({
    key: FAKE_GRID_KEY,
    cwd: "/架空/ハブ",
    host: HOST,
    children: {
      start: (cwd) => {
        calls.started.push(cwd)
        return { kind: "started", index: 9 }
      },
      stopChild: (index) => {
        calls.stopped.push(index)
        const known = states.some((state) => state.kind === "failed" && state.index === index)
        return Promise.resolve(known ? "dismissed" : "missing")
      },
      restartChild: (index) => {
        calls.restarted.push(index)
        return Promise.resolve(options.restart ?? { kind: "missing" })
      },
      states: () => states,
      revision: () => 7,
    },
    isStopping: () => options.stopping ?? false,
    onReopen: (request) => {
      calls.reopened.push(request)
      return Promise.resolve()
    },
    onStopAll: () => {
      calls.stopAll.push(1)
      return Promise.resolve()
    },
  })
  servers.push(server)
  const port = await listen(server)
  return { origin: `http://127.0.0.1:${String(port)}`, calls }
}

function postReopen(origin: string, body: unknown): Promise<Response> {
  return fetch(new URL(roomGridReopenPath(FAKE_GRID_KEY), origin), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
}

/** ハブのページの `fetch` と同じく `Origin`（既定はハブ自身）を付けて POST する。 */
function postFromPage(
  hubOrigin: string,
  path: string,
  options: { readonly origin?: string; readonly child?: number; readonly body?: unknown } = {},
): Promise<Response> {
  const target = new URL(path, hubOrigin)
  if (options.child !== undefined) {
    target.searchParams.set(CHILD_QUERY_NAME, String(options.child))
  }
  return fetch(target, {
    method: "POST",
    headers: { origin: options.origin ?? hubOrigin, "content-type": "application/json" },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  })
}

describe("打ち直しの口", () => {
  test("通った頼みは 202 を返してから、受け手に cwd と count を渡す", async () => {
    const hub = await startHub()

    const response = await postReopen(hub.origin, { cwd: dir(), count: 2 })

    expect(response.status).toBe(202)
    await vi.waitFor(() => {
      expect(hub.calls.reopened).toEqual([{ cwd: dir(), count: 2 }])
    })
  })

  test.each([
    ["実在しない cwd", () => ({ cwd: join(dir(), "無い") })],
    ["相対パスの cwd", () => ({ cwd: "." })],
    ["範囲の外の count", () => ({ cwd: dir(), count: 0 })],
  ])("%s は 400 で、受け手を呼ばない", async (_name, body) => {
    const hub = await startHub()

    const response = await postReopen(hub.origin, body())

    expect(response.status).toBe(400)
    expect(hub.calls.reopened).toEqual([])
  })

  test("止めている最中は 503 で、受け手を呼ばない", async () => {
    const hub = await startHub({ stopping: true })

    const response = await postReopen(hub.origin, { cwd: dir() })

    expect(response.status).toBe(503)
    expect(hub.calls.reopened).toEqual([])
  })
})

describe("格子のページ", () => {
  test("リファラを送らせない方針で返す", async () => {
    const hub = await startHub()

    const response = await fetch(new URL(roomGridPath(FAKE_GRID_KEY), hub.origin))

    expect(response.status).toBe(200)
    expect(response.headers.get("referrer-policy")).toBe("no-referrer")
  })
})

describe("全部止めて終わるの口", () => {
  test("部屋のオリジンからは 403 で、受け手を呼ばない", async () => {
    const hub = await startHub()

    const response = await postFromPage(hub.origin, roomGridStopAllPath(FAKE_GRID_KEY), {
      origin: ROOM_ORIGIN,
    })

    expect(response.status).toBe(403)
    expect(hub.calls.stopAll).toEqual([])
  })

  test("ハブのオリジンからは 202 を返してから受け手を呼ぶ", async () => {
    const hub = await startHub()

    const response = await postFromPage(hub.origin, roomGridStopAllPath(FAKE_GRID_KEY))

    expect(response.status).toBe(202)
    await vi.waitFor(() => {
      expect(hub.calls.stopAll).toHaveLength(1)
    })
  })
})

describe("部屋の操作の口", () => {
  test("部屋のオリジンからの追加と停止は 403 で、持ち主を呼ばない", async () => {
    const hub = await startHub()

    const added = await postFromPage(hub.origin, hubRoutePath("add-room", FAKE_GRID_KEY), {
      origin: ROOM_ORIGIN,
      body: { place: "directory", path: dir() },
    })
    const stopped = await postFromPage(hub.origin, hubRoutePath("stop-room", FAKE_GRID_KEY), {
      origin: ROOM_ORIGIN,
      child: 1,
    })

    expect([added.status, stopped.status]).toEqual([403, 403])
    expect(hub.calls.started).toEqual([])
    expect(hub.calls.stopped).toEqual([])
  })

  test("鍵の無い停止は 403 で、持ち主を呼ばない", async () => {
    const hub = await startHub()

    const response = await postFromPage(hub.origin, "/room-grid/stop", { child: 1 })

    expect(response.status).toBe(403)
    expect(hub.calls.stopped).toEqual([])
  })

  test("ハブの子に無い番号の停止（外の部屋を止める要求）は 404 で、何も止めない", async () => {
    const hub = await startHub()

    const response = await postFromPage(hub.origin, hubRoutePath("stop-room", FAKE_GRID_KEY), {
      child: 5,
    })

    expect(response.status).toBe(404)
    expect(hub.calls.stopped).toEqual([5])
  })

  test("失敗の行の停止は、行を消して 200", async () => {
    const hub = await startHub({ states: [FAILED_CHILD] })

    const response = await postFromPage(hub.origin, hubRoutePath("stop-room", FAKE_GRID_KEY), {
      child: 1,
    })

    expect(response.status).toBe(200)
    expect(await response.text()).toBe("行を消した")
  })

  test("ほかのディレクトリの追加は 202 で、cwd が持ち主に届く", async () => {
    const hub = await startHub()

    const response = await postFromPage(hub.origin, hubRoutePath("add-room", FAKE_GRID_KEY), {
      body: { place: "directory", path: dir() },
    })

    expect(response.status).toBe(202)
    expect(hub.calls.started).toEqual([dir()])
  })

  test.each([
    ["存在しないディレクトリ", () => ({ place: "directory", path: join(dir(), "無い") })],
    ["部屋の無い作業ツリーに無いパス", () => ({ place: "worktree", path: dir() })],
  ])("%s の追加は 400 で、持ち主を呼ばない", async (_name, body) => {
    const hub = await startHub()

    const response = await postFromPage(hub.origin, hubRoutePath("add-room", FAKE_GRID_KEY), {
      body: body(),
    })

    expect(response.status).toBe(400)
    expect(hub.calls.started).toEqual([])
  })

  test("止めている最中の追加は 503 で、持ち主を呼ばない", async () => {
    const hub = await startHub({ stopping: true })

    const response = await postFromPage(hub.origin, hubRoutePath("add-room", FAKE_GRID_KEY), {
      body: { place: "directory", path: dir() },
    })

    expect(response.status).toBe(503)
    expect(hub.calls.started).toEqual([])
  })

  test.each([
    [{ kind: "started", index: 2 }, 202],
    [{ kind: "busy" }, 409],
    [{ kind: "missing" }, 404],
    [{ kind: "hub-stopping" }, 503],
  ] as const)("起こし直しが %o なら %i", async (restart, status) => {
    const hub = await startHub({ restart })

    const response = await postFromPage(hub.origin, hubRoutePath("restart-room", FAKE_GRID_KEY), {
      child: 1,
    })

    expect(response.status).toBe(status)
    expect(hub.calls.restarted).toEqual([1])
  })

  test("ログを開けないホストでは 502 で、本文にログのパスを出す", async () => {
    const hub = await startHub({ states: [FAILED_CHILD] })

    const response = await postFromPage(hub.origin, hubRoutePath("open-room-log", FAKE_GRID_KEY), {
      child: 1,
    })

    expect(response.status).toBe(502)
    expect(await response.text()).toContain(LOG_PATH)
  })

  test("ハブの子に無い番号のログは 404", async () => {
    const hub = await startHub({ states: [FAILED_CHILD] })

    const response = await postFromPage(hub.origin, hubRoutePath("open-room-log", FAKE_GRID_KEY), {
      child: 2,
    })

    expect(response.status).toBe(404)
  })

  test("版は鍵つきの GET に JSON で答え、覚えさせない", async () => {
    const hub = await startHub()

    const response = await fetch(new URL(hubRoutePath("revision", FAKE_GRID_KEY), hub.origin))

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.json()).toEqual({ revision: 7 })
  })
})
