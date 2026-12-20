// 作業ツリーの検査と削除の口の答えを、読み直し・作業ツリーの口・子の停止の代役で組んで見る。

import { afterEach, describe, expect, test, vi } from "vitest"

import type { RoomRepository } from "../../../scripts/hub/room-grid.ts"
import type { RepositoryWorktrees } from "../../../scripts/hub/room-group.ts"
import type { RoomSlot } from "../../../scripts/hub/room-slot.ts"
import {
  inspectionView,
  type WorktreeGitInspection,
  type WorktreeRooms,
} from "../../../scripts/hub/worktree-inspect.ts"
import { createWorktreeRemovalRoutes } from "../../../scripts/hub/worktree-remove-route.ts"
import type { WorktreeRemovalOutcome } from "../../../scripts/hub/worktree-remove.ts"

const REPOSITORY = { name: "架空のリポジトリ", path: "~/架空/repo" } satisfies RoomRepository

const CLEAN = {
  defaultBranch: "main",
  uncommitted: { kind: "ok", entries: [] },
  commits: { kind: "ok", ahead: 0, unpushed: 0 },
  branch: { kind: "merged", name: "repo-2", base: "main", inHead: true },
  submodules: { kind: "ok", paths: [], unpushed: [] },
} satisfies WorktreeGitInspection

const DIRTY = {
  ...CLEAN,
  uncommitted: { kind: "ok", entries: [{ status: "??", path: "a.txt" }] },
} satisfies WorktreeGitInspection

function runningRoom(port: number, cwd: string, child?: number): RoomSlot {
  return {
    kind: "running",
    room: {
      port,
      name: `架空の間 ${String(port)}`,
      url: "http://127.0.0.1/",
      cwd,
      repository: REPOSITORY,
    },
    owner:
      child === undefined
        ? { kind: "external" }
        : { kind: "spawned", child: { index: child, pid: 100 + child, cwd, logPath: "/架空/log" } },
  }
}

const SPAWNED_ROOM = runningRoom(7330, "/架空/repo-2", 4)

const FAILED_ROW = {
  kind: "failed",
  index: 5,
  cwd: "/架空/repo-2",
  logPath: "/架空/log",
  worktree: "repo-2",
  repository: REPOSITORY,
  reason: "setup",
} satisfies RoomSlot

const REPOSITORIES = [
  {
    repository: REPOSITORY,
    worktrees: [
      { path: "/架空/repo", branch: "main", cwds: [] },
      { path: "/架空/repo-2", branch: "repo-2", cwds: ["/架空/repo-2"] },
      { path: "/架空/repo-3", branch: "repo-3", cwds: ["/架空/repo-3"] },
    ],
  },
] satisfies readonly RepositoryWorktrees[]

const WITH_ROOM = {
  spawned: [{ child: 4, name: "架空の間 7330", port: 7330 }],
  external: [],
  failed: [],
} satisfies WorktreeRooms

afterEach(() => {
  vi.useRealTimers()
})

/** ダイアログに `git` を出したページが送る削除の本文。 */
function shownBody(git: WorktreeGitInspection, withRoom: boolean): string {
  const { discard, seen } = inspectionView(
    git,
    withRoom ? WITH_ROOM : { ...WITH_ROOM, spawned: [] },
  )
  return JSON.stringify({ path: "/架空/repo-2", discard, seen })
}

/**
 * 代役の世界。`inspections` は検査の口が順に返す答え（最後の1つを繰り返す）、`stop` は子の止まり方
 * （`stops` は行が消える・`stays` は止めても行が残る・`hangs` は決着しない）。`log` は呼ばれた順。
 */
function world(
  options: {
    readonly slots?: readonly RoomSlot[]
    readonly inspections?: readonly WorktreeGitInspection[]
    readonly stop?: "stops" | "stays" | "hangs"
    readonly removed?: WorktreeRemovalOutcome
  } = {},
): {
  readonly log: readonly string[]
  readonly handlers: ReturnType<typeof createWorktreeRemovalRoutes>
} {
  const slots = [runningRoom(7331, "/架空/repo-3"), ...(options.slots ?? [])]
  const inspections = [...(options.inspections ?? [CLEAN])]
  const log: string[] = []
  const handlers = createWorktreeRemovalRoutes({
    read: () => ({ repositories: REPOSITORIES, slots }),
    hubCheckout: "/架空/ハブ",
    worktrees: {
      inspect: (target) => {
        log.push(`inspect ${target.path}`)
        return Promise.resolve(
          (inspections.length > 1 ? inspections.shift() : inspections[0]) ?? CLEAN,
        )
      },
      remove: (removal) => {
        log.push(`remove force=${String(removal.force)} branch=${removal.branch ?? "-"}`)
        return Promise.resolve(options.removed ?? { kind: "removed" })
      },
    },
    stopChild: (index) => {
      log.push(`stop ${String(index)}`)
      if (options.stop === "hangs") {
        return new Promise(() => {})
      }
      const at = slots.findIndex(
        (slot) =>
          (slot.kind === "running"
            ? slot.owner.kind === "spawned" && slot.owner.child.index
            : slot.index) === index,
      )
      if (options.stop !== "stays" && at >= 0) {
        slots.splice(at, 1)
      }
      return Promise.resolve("stopped")
    },
  })
  return { log, handlers }
}

describe("検査の口", () => {
  test.each([
    ["形の違う本文", "{}", 400],
    ["大きすぎる本文", undefined, 400],
    ["一覧に無いパス", JSON.stringify({ path: "/架空/無い" }), 400],
    ["本体のチェックアウト", JSON.stringify({ path: "/架空/repo" }), 409],
    ["外の部屋が動いている作業ツリー", JSON.stringify({ path: "/架空/repo-3" }), 409],
  ])("%sは %i で、作業ツリーの口を呼ばない", async (_name, body, status) => {
    const { log, handlers } = world()

    const reply = await handlers.inspect(body)

    expect(reply).toMatchObject({ status, json: false })
    expect(log).toEqual([])
  })

  test("消せる作業ツリーは口に本体のパスと枝を渡し、行・ボタンの語・印を JSON で返す", async () => {
    const inspected: unknown[] = []
    const handlers = createWorktreeRemovalRoutes({
      read: () => ({ repositories: REPOSITORIES, slots: [] }),
      hubCheckout: "/架空/ハブ",
      worktrees: {
        inspect: (target) => {
          inspected.push(target)
          return Promise.resolve(CLEAN)
        },
        remove: () => Promise.reject(new Error("消さない")),
      },
      stopChild: () => Promise.reject(new Error("止めない")),
    })

    const reply = await handlers.inspect(JSON.stringify({ path: "/架空/repo-2" }))

    expect(reply).toMatchObject({ status: 200, json: true })
    expect(inspected).toEqual([
      { repositoryCwd: "/架空/repo", path: "/架空/repo-2", branch: "repo-2" },
    ])
    expect(JSON.parse(reply.body)).toMatchObject({
      rows: [{ label: "未コミットの変更" }, {}, {}, {}],
      submit: "削除",
      seen: { uncommittedCount: 0, roomChildren: [] },
    })
  })
})

describe("削除の口", () => {
  test("開いたあとに未コミットが増えた要求は 409 で、部屋を止めず消さない", async () => {
    const { log, handlers } = world({ slots: [SPAWNED_ROOM], inspections: [DIRTY] })

    const reply = await handlers.remove(shownBody(CLEAN, true))

    expect(reply.status).toBe(409)
    expect(reply.body).toContain("（0 → 1 ファイル）")
    expect(log).toEqual(["inspect /架空/repo-2"])
  })

  test("部屋のある作業ツリーは、部屋を止め、検査し直してから消し、失敗の行も消す", async () => {
    const { log, handlers } = world({ slots: [SPAWNED_ROOM, FAILED_ROW] })

    const reply = await handlers.remove(shownBody(CLEAN, true))

    expect(reply).toEqual({ status: 200, body: "", json: false })
    expect(log).toEqual([
      "inspect /架空/repo-2",
      "stop 4",
      "inspect /架空/repo-2",
      "remove force=false branch=repo-2",
      "stop 5",
    ])
  })

  test("止めたあとも部屋が残れば 409 で消さない", async () => {
    const { log, handlers } = world({ slots: [SPAWNED_ROOM], stop: "stays" })

    const reply = await handlers.remove(shownBody(CLEAN, true))

    expect(reply).toMatchObject({ status: 409, body: "部屋が止まらなかったので消さなかった" })
    expect(log).not.toContain("remove force=false branch=repo-2")
  })

  test("止める子が上限まで決着しなければ 409 で消さず、そのあいだの同じパスの要求も 409", async () => {
    vi.useFakeTimers()
    const { log, handlers } = world({ slots: [SPAWNED_ROOM], stop: "hangs" })

    const first = handlers.remove(shownBody(CLEAN, true))
    const second = await handlers.remove(shownBody(CLEAN, true))
    await vi.advanceTimersByTimeAsync(15_000)

    expect(second).toMatchObject({ status: 409, body: "同じ作業ツリーを消している最中" })
    expect(await first).toMatchObject({ status: 409, body: "部屋が止まらなかったので消さなかった" })
    expect(log).toEqual(["inspect /架空/repo-2", "stop 4"])
  })

  test("止めたあとの検査し直しで断れば、部屋は止めたことを頭に付けて 409", async () => {
    const { handlers } = world({ slots: [SPAWNED_ROOM], inspections: [CLEAN, DIRTY] })

    const reply = await handlers.remove(shownBody(CLEAN, true))

    expect(reply.status).toBe(409)
    expect(reply.body).toMatch(/^部屋は止めた。ダイアログを開いたあとに未コミットの変更が変わった/u)
  })

  test("口の remove が失敗なら 502 で、部屋は止めたことと git の1行を返す", async () => {
    const { handlers } = world({
      slots: [SPAWNED_ROOM],
      removed: { kind: "failed", message: "fatal: 架空の失敗" },
    })

    const reply = await handlers.remove(shownBody(CLEAN, true))

    expect(reply).toMatchObject({
      status: 502,
      body: "部屋は止めた。作業ツリーを消せなかった: fatal: 架空の失敗",
    })
  })

  test("git branch -d が断れば 200 で、枝を残した知らせを返す", async () => {
    const merged = {
      ...CLEAN,
      branch: { kind: "merged", name: "repo-2", base: "origin/main", inHead: false },
    } satisfies WorktreeGitInspection
    const { handlers } = world({
      inspections: [merged],
      removed: { kind: "removed", branchRefusal: "error: the branch 'repo-2' is not fully merged" },
    })

    const reply = await handlers.remove(shownBody(merged, false))

    expect(reply).toEqual({
      status: 200,
      body: "ブランチ repo-2 は残した（git branch -d が断った: error: the branch 'repo-2' is not fully merged）",
      json: false,
    })
  })

  test("開いたあとに外の部屋が起きた作業ツリーは 409 で、検査もしない", async () => {
    const { log, handlers } = world({ slots: [runningRoom(7332, "/架空/repo-2")] })

    const reply = await handlers.remove(shownBody(CLEAN, false))

    expect(reply).toMatchObject({
      status: 409,
      body: "外の部屋（架空の間 7332）が動いているので消さない",
    })
    expect(log).toEqual([])
  })

  test("形の違う本文は 400", async () => {
    const { log, handlers } = world()

    expect(await handlers.remove(JSON.stringify({ path: "/架空/repo-2" }))).toMatchObject({
      status: 400,
    })
    expect(log).toEqual([])
  })
})
