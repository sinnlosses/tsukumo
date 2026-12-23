// ハブのサーバを実際に待ち受けさせ、口ごとの答えと受け手の呼ばれ方を見る。

import { mkdirSync, realpathSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, test, vi } from "vitest"

import { HUB_CONTENT_SECURITY_POLICY } from "../../../scripts/hub/hub-shell.ts"
import { hubRoutePath } from "../../../scripts/hub/room-grid.ts"
import { readRoomRepository } from "../../../scripts/hub/room-repository.ts"
import type { HubChildState } from "../../../scripts/hub/room-slot.ts"
import {
  HUB_ASSET_PATH_PREFIX,
  HUB_ROUTE_PATHS,
  PORT_QUERY_NAME,
} from "../../../src/browser/components/page/hub/domain/hub-route.ts"
import { hubSnapshotSchema } from "../../../src/browser/components/page/hub/domain/hub-snapshot.ts"
import { userHomeDir } from "../../../src/server/adapter/tsukumo-home.ts"
import type { Host } from "../../../src/server/host/core/host.ts"
import { hexColorSchema } from "../../../src/shared/session/gear-preference.ts"
import { SESSION_TOKEN_QUERY_NAME } from "../../../src/shared/view-server/session-socket.ts"
import { git, initGitRepository } from "../../fixture/git-repository.ts"
import {
  FAKE_GRID_KEY,
  HOST,
  HUB_BUNDLE,
  HUB_CHUNK,
  LOG_PATH,
  postFromPage,
  useHubServers,
} from "../../fixture/hub-server.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const ROOM_ORIGIN = "http://127.0.0.1:7327"
const FAILED_CHILD = {
  kind: "failed",
  index: 1,
  cwd: "/架空/作業場",
  logPath: LOG_PATH,
  reason: "exited",
} satisfies HubChildState

const dir = useTempDir("hub-server")
const startHub = useHubServers()

function postReopen(origin: string, body: unknown): Promise<Response> {
  return fetch(new URL(hubRoutePath("reopen", FAKE_GRID_KEY), origin), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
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

describe("React のページの殻", () => {
  test("鍵つきの GET に、覚えさせずリファラを送らせない HTML を CSP つきで返す", async () => {
    const hub = await startHub()

    const response = await fetch(new URL(hubRoutePath("grid", FAKE_GRID_KEY), hub.origin))

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("referrer-policy")).toBe("no-referrer")
    expect(response.headers.get("content-security-policy")).toBe(HUB_CONTENT_SECURITY_POLICY)
  })

  test("殻を返すたびに歯車の色を読み直して焼き、ハブの鍵も部屋の起動トークンも本文に載せない", async () => {
    const colors = ["#101820", "#203040"].map((color) => hexColorSchema.parse(color))
    const hub = await startHub({ readAppearanceColor: () => ({ ground: colors.shift() }) })
    const shell = () =>
      fetch(new URL(hubRoutePath("grid", FAKE_GRID_KEY), hub.origin)).then((response) =>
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

    const response = await fetch(new URL(HUB_ROUTE_PATHS.grid, hub.origin))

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

    const response = await postFromPage(hub.origin, hubRoutePath("stop-all", FAKE_GRID_KEY), {
      origin: ROOM_ORIGIN,
    })

    expect(response.status).toBe(403)
    expect(hub.calls.stopAll).toEqual([])
  })

  test("ハブのオリジンからは 202 を返してから受け手を呼ぶ", async () => {
    const hub = await startHub()

    const response = await postFromPage(hub.origin, hubRoutePath("stop-all", FAKE_GRID_KEY))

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

describe("作業ツリーの様子の口", () => {
  test("鍵つきの GET に、覚えさせない JSON で様子の並びを返す", async () => {
    const hub = await startHub()

    const response = await fetch(
      new URL(hubRoutePath("worktree-states", FAKE_GRID_KEY), hub.origin),
    )

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8")
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.json()).toEqual({ states: [] })
  })

  test("鍵の無い GET は 403", async () => {
    const hub = await startHub()

    const response = await fetch(new URL(HUB_ROUTE_PATHS["worktree-states"], hub.origin))

    expect(response.status).toBe(403)
  })
})

describe("部屋のタブへ移る口", () => {
  const path = `${hubRoutePath("bring-to-front", FAKE_GRID_KEY)}&${PORT_QUERY_NAME}=7403`

  test("タブを前に出せないホストでは 404", async () => {
    const hub = await startHub({ host: HOST })

    const response = await postFromPage(hub.origin, path)

    expect(response.status).toBe(404)
    expect(await response.text()).toBe("not found\n")
  })

  test("所在に無い port は 404 で、ホストを呼ばない", async () => {
    const bringViewToFront = vi.fn<NonNullable<Host["bringViewToFront"]>>(() =>
      Promise.resolve({ kind: "ok" }),
    )
    const hub = await startHub({ host: { ...HOST, bringViewToFront } })

    const response = await postFromPage(hub.origin, path)

    expect(response.status).toBe(404)
    expect(await response.text()).toBe("部屋が見つからない（再読み込みで並べ直す）")
    expect(bringViewToFront).not.toHaveBeenCalled()
  })
})

test("止めている最中の削除は 503", async () => {
  const hub = await startHub({ stopping: true })

  const response = await postFromPage(hub.origin, hubRoutePath("remove-worktree", FAKE_GRID_KEY), {
    body: { path: dir() },
  })

  expect(response.status).toBe(503)
})
