// ハブのサーバを実際に待ち受けさせ、口ごとの答えと受け手の呼ばれ方を見る。

import { mkdirSync, realpathSync, writeFileSync } from "node:fs"
import type { Server } from "node:http"
import { join } from "node:path"

import { afterEach, describe, expect, test, vi } from "vitest"

import { createHubServer, listen } from "../../../scripts/hub/hub-server.ts"
import { HUB_CONTENT_SECURITY_POLICY } from "../../../scripts/hub/hub-shell.ts"
import type { ReopenRequest } from "../../../scripts/hub/reopen-hub.ts"
import {
  hubRoutePath,
  roomGridPath,
  roomGridReopenPath,
  roomGridStopAllPath,
} from "../../../scripts/hub/room-grid.ts"
import { readRoomRepository } from "../../../scripts/hub/room-repository.ts"
import type { HubChildState, PreparationReport } from "../../../scripts/hub/room-slot.ts"
import type { RestartChildResult } from "../../../scripts/hub/spawn-children.ts"
import type { WorktreeCreation } from "../../../scripts/hub/worktree-create.ts"
import {
  CHILD_QUERY_NAME,
  HUB_ASSET_PATH_PREFIX,
  HUB_ROUTE_PATHS,
} from "../../../src/browser/components/page/hub/domain/hub-route.ts"
import { hubSnapshotSchema } from "../../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import { userHomeDir } from "../../../src/server/adapter/tsukumo-home.ts"
import type { Host } from "../../../src/server/host/core/host.ts"
import type { UiBundle } from "../../../src/server/view-server/adapter/build/bundle.ts"
import {
  type AppearanceColorOverride,
  hexColorSchema,
} from "../../../src/shared/session/gear-preference.ts"
import { SESSION_TOKEN_QUERY_NAME } from "../../../src/shared/view-server/session-socket.ts"
import { git, initGitRepository } from "../../fixture/git-repository.ts"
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

const HUB_CHUNK = Buffer.from("export const lazy = 1\n")

const HUB_BUNDLE = {
  uiScript: Buffer.from("import('./lazy.js')\n"),
  styleSheet: Buffer.from("body { margin: 0 }\n"),
  chunks: new Map([["lazy.js", HUB_CHUNK]]),
  etag: `"fakeetag"`,
} satisfies UiBundle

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

/** 持ち主と受け手が呼ばれた引数。`prepared` は準備つきで起こした場所、`created` は作業ツリーの口に渡った中身。 */
type HubCalls = {
  readonly reopened: ReopenRequest[]
  readonly started: string[]
  readonly prepared: { readonly cwd: string; readonly repositoryCwd: string }[]
  readonly created: WorktreeCreation[]
  readonly stopped: number[]
  readonly restarted: number[]
  readonly stopAll: number[]
}

const PREPARATION_REPORT = {
  step: () => {},
  log: () => {},
  signal: new AbortController().signal,
} satisfies PreparationReport

async function startHub(
  options: {
    readonly stopping?: boolean
    readonly states?: readonly HubChildState[]
    readonly restart?: RestartChildResult
    readonly cwd?: string
    readonly readAppearanceColor?: () => AppearanceColorOverride
  } = {},
): Promise<{ readonly origin: string; readonly calls: HubCalls }> {
  const calls: HubCalls = {
    reopened: [],
    started: [],
    prepared: [],
    created: [],
    stopped: [],
    restarted: [],
    stopAll: [],
  }
  const states = options.states ?? []
  const server = createHubServer({
    key: FAKE_GRID_KEY,
    cwd: options.cwd ?? "/架空/ハブ",
    host: HOST,
    pageBundle: HUB_BUNDLE,
    readAppearanceColor: options.readAppearanceColor ?? (() => ({})),
    worktrees: {
      create: (creation) => {
        calls.created.push(creation)
        return Promise.resolve({ kind: "ready" })
      },
      inspect: () => Promise.reject(new Error("検査の口は呼ばれない")),
      remove: () => Promise.reject(new Error("削除の口は呼ばれない")),
    },
    children: {
      start: (cwd) => {
        calls.started.push(cwd)
        return { kind: "started", index: 9 }
      },
      startPrepared: (place, prepare) => {
        calls.prepared.push(place)
        void prepare(PREPARATION_REPORT)
        return { kind: "started", index: 10 }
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

describe("React のページの殻", () => {
  test("鍵つきの GET に、覚えさせずリファラを送らせない HTML を CSP つきで返す", async () => {
    const hub = await startHub()

    const response = await fetch(new URL(hubRoutePath("grid-next", FAKE_GRID_KEY), hub.origin))

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("referrer-policy")).toBe("no-referrer")
    expect(response.headers.get("content-security-policy")).toBe(HUB_CONTENT_SECURITY_POLICY)
  })

  test("殻を返すたびに歯車の色を読み直して焼き、ハブの鍵も部屋の起動トークンも本文に載せない", async () => {
    const colors = ["#101820", "#203040"].map((color) => hexColorSchema.parse(color))
    const hub = await startHub({ readAppearanceColor: () => ({ ground: colors.shift() }) })
    const shell = () =>
      fetch(new URL(hubRoutePath("grid-next", FAKE_GRID_KEY), hub.origin)).then((response) =>
        response.text(),
      )

    const [first, second] = [await shell(), await shell()]

    expect(first).toContain(`style="--ground:#101820;--accent:var(--hub-accent)"`)
    expect(second).toContain(`style="--ground:#203040;--accent:var(--hub-accent)"`)
    expect(first).not.toMatch(new RegExp(`[?&]${SESSION_TOKEN_QUERY_NAME}=`, "u"))
    expect(first).not.toContain(FAKE_GRID_KEY)
  })

  test("鍵の無い GET は 403", async () => {
    const hub = await startHub()

    const response = await fetch(new URL(HUB_ROUTE_PATHS["grid-next"], hub.origin))

    expect(response.status).toBe(403)
  })
})

describe("表示の形の口", () => {
  test("鍵つきの GET に、覚えさせずリファラを送らせない JSON で、ページの schema を通る形を返す", async () => {
    const hub = await startHub({ states: [FAILED_CHILD] })

    const response = await fetch(new URL(hubRoutePath("snapshot", FAKE_GRID_KEY), hub.origin))
    const snapshot = hubSnapshotSchema.parse(await response.json())

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("referrer-policy")).toBe("no-referrer")
    expect(snapshot.revision).toBe(7)
    expect(snapshot.groups.flatMap(({ rows }) => rows.map(({ kind }) => kind))).toEqual(["failed"])
  })

  test("鍵の無い GET は 403", async () => {
    const hub = await startHub()

    const response = await fetch(new URL(HUB_ROUTE_PATHS.snapshot, hub.origin))

    expect(response.status).toBe(403)
  })
})

describe("組み立て物の口", () => {
  test.each([
    ["入口", "hub.js", HUB_BUNDLE.uiScript, "text/javascript; charset=utf-8"],
    ["CSS", "hub.css", HUB_BUNDLE.styleSheet, "text/css; charset=utf-8"],
    ["チャンク", "lazy.js", HUB_CHUNK, "text/javascript; charset=utf-8"],
  ])("%s は鍵の無い GET に ETag つきで中身を返す", async (_name, file, content, contentType) => {
    const hub = await startHub()

    const response = await fetch(new URL(`${HUB_ASSET_PATH_PREFIX}${file}`, hub.origin))

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe(contentType)
    expect(response.headers.get("cache-control")).toBe("no-cache")
    expect(response.headers.get("etag")).toBe(HUB_BUNDLE.etag)
    expect(Buffer.from(await response.arrayBuffer()).equals(content)).toBe(true)
  })

  test("組み立て物の表に無い名前は 404", async () => {
    const hub = await startHub()

    const response = await fetch(new URL(`${HUB_ASSET_PATH_PREFIX}main.css`, hub.origin))

    expect(response.status).toBe(404)
  })

  test("同じ ETag を持つ要求には本文を返さず 304", async () => {
    const hub = await startHub()

    const response = await fetch(new URL(`${HUB_ASSET_PATH_PREFIX}hub.js`, hub.origin), {
      headers: { "if-none-match": HUB_BUNDLE.etag },
    })

    expect(response.status).toBe(304)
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

describe("作業ツリーの作成の口", () => {
  /** ハブを打つ一時のリポジトリ（コミット1つ・枝 `existing` あり）と、並べたリポジトリの `path`。 */
  async function hubRepository(): Promise<{ readonly cwd: string; readonly repository: string }> {
    const cwd = join(realpathSync(dir()), "repo")
    await initGitRepository(cwd)
    writeFileSync(join(cwd, "README.md"), "架空のリポジトリ")
    await git(cwd, "add", "README.md")
    await git(cwd, "commit", "--quiet", "-m", "最初のコミット")
    await git(cwd, "branch", "existing")
    return { cwd, repository: readRoomRepository(cwd, userHomeDir())?.path ?? "" }
  }

  function postCreate(
    origin: string,
    body: unknown,
    options: { readonly origin?: string } = {},
  ): Promise<Response> {
    return postFromPage(origin, hubRoutePath("create-worktree", FAKE_GRID_KEY), {
      ...options,
      body,
    })
  }

  test("受けたら 202 で、リポジトリの隣の置き場の中身を作業ツリーの口へ渡す", async () => {
    const { cwd, repository } = await hubRepository()
    const hub = await startHub({ cwd })

    const response = await postCreate(hub.origin, {
      repository,
      name: "repo-2",
      branch: "topic",
      base: "main",
      install: false,
    })

    expect(response.status).toBe(202)
    const place = join(realpathSync(dir()), "repo-2")
    expect(hub.calls.prepared).toEqual([{ cwd: place, repositoryCwd: cwd }])
    await vi.waitFor(() => {
      expect(hub.calls.created).toEqual([
        {
          repositoryCwd: cwd,
          name: "repo-2",
          branch: "topic",
          base: "main",
          place,
          install: false,
        },
      ])
    })
  })

  test.each([
    [
      "部屋のオリジンから",
      (hubOrigin: string, body: unknown) => postCreate(hubOrigin, body, { origin: ROOM_ORIGIN }),
    ],
    [
      "鍵なしで",
      (hubOrigin: string, body: unknown) =>
        postFromPage(hubOrigin, "/room-grid/worktree-create", { body }),
    ],
  ])("%sの作成は 403 で、持ち主を呼ばない", async (_name, post) => {
    const { cwd, repository } = await hubRepository()
    const hub = await startHub({ cwd })

    const response = await post(hub.origin, {
      repository,
      name: "repo-2",
      branch: "repo-2",
      base: "main",
      install: true,
    })

    expect(response.status).toBe(403)
    expect(hub.calls.prepared).toEqual([])
  })

  test.each([
    ["並べていないリポジトリ", { repository: "/架空/よそ" }],
    ["空白を含む名前", { name: "a b" }],
    ["- で始まる名前", { name: "-x" }],
    ["/ を含む名前", { name: "a/b" }],
    ["既にあるブランチ", { branch: "existing" }],
    ["無い元のブランチ", { base: "無い" }],
    ["既にある置き場", { name: "taken" }],
  ])("%sの作成は 400 で、持ち主を呼ばない", async (_name, overrides) => {
    const { cwd, repository } = await hubRepository()
    mkdirSync(join(dir(), "taken"))
    const hub = await startHub({ cwd })

    const response = await postCreate(hub.origin, {
      repository,
      name: "repo-2",
      branch: "repo-2",
      base: "main",
      install: true,
      ...overrides,
    })

    expect(response.status).toBe(400)
    expect(hub.calls.prepared).toEqual([])
  })

  test("止めている最中は 503 で、持ち主を呼ばない", async () => {
    const { cwd, repository } = await hubRepository()
    const hub = await startHub({ cwd, stopping: true })

    const response = await postCreate(hub.origin, {
      repository,
      name: "repo-2",
      branch: "repo-2",
      base: "main",
      install: true,
    })

    expect(response.status).toBe(503)
    expect(hub.calls.prepared).toEqual([])
  })
})

describe.each(["inspect-worktree", "remove-worktree"] as const)("作業ツリーの %s の口", (kind) => {
  const path = hubRoutePath(kind, FAKE_GRID_KEY)
  const body = () => ({
    path: dir(),
    discard: false,
    seen: { uncommittedDigest: "", uncommittedCount: 0, roomChildren: [] },
  })

  test("部屋のオリジンからは 403", async () => {
    const hub = await startHub()

    const response = await postFromPage(hub.origin, path, { origin: ROOM_ORIGIN, body: body() })

    expect(response.status).toBe(403)
  })

  test("並べていない作業ツリーのパスは 400", async () => {
    const hub = await startHub()

    const response = await postFromPage(hub.origin, path, { body: body() })

    expect(response.status).toBe(400)
    expect(await response.text()).toContain("並べている作業ツリーでない")
  })
})

test("止めている最中の削除は 503", async () => {
  const hub = await startHub({ stopping: true })

  const response = await postFromPage(hub.origin, hubRoutePath("remove-worktree", FAKE_GRID_KEY), {
    body: { path: dir() },
  })

  expect(response.status).toBe(503)
})
