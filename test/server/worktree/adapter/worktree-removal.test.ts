// 一時ディレクトリの bare の remote とその clone で動かし、検査の値と、消えた・残った作業ツリーと枝を外から見る。

import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { beforeEach, describe, expect, it } from "vitest"

import { readWorktreeList } from "../../../../src/server/worktree/adapter/worktree-read.ts"
import {
  inspectWorktreeGit,
  removeWorktreeGit,
} from "../../../../src/server/worktree/adapter/worktree-removal.ts"
import { createWorktreeActivities } from "../../../../src/server/worktree/core/worktree-activity.ts"
import {
  inspectWorktree,
  type RemovalTarget,
  removeWorktree,
  type WorktreeRemovalPorts,
} from "../../../../src/server/worktree/core/worktree-removal-run.ts"
import type { SessionSlot } from "../../../../src/shared/session/session-slot.ts"
import type {
  InspectedSession,
  WorktreeInspection,
} from "../../../../src/shared/worktree/worktree-removal.ts"
import { git, initGitRepository } from "../../../fixture/git-repository.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"
import { runSubprocess, runSubprocessOrThrow } from "../../../fixture/subprocess.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const tempDir = useTempDir("worktree-removal")

let root = ""

beforeEach(() => {
  root = realpathSync(tempDir())
})

async function commitFile(repository: string, name: string): Promise<void> {
  writeFileSync(join(repository, name), "架空の中身\n")
  await git(repository, "add", name)
  await git(repository, "commit", "--quiet", "-m", name)
}

/** 作者・署名・フックを、利用者の git の設定に左右されないよう上書きする。 */
async function configureRepository(path: string): Promise<void> {
  await git(path, "config", "user.name", "tsukumo-test")
  await git(path, "config", "user.email", "tsukumo-test@example.invalid")
  await git(path, "config", "commit.gpgsign", "false")
  await git(path, "config", "core.hooksPath", "/dev/null")
}

async function bareWithCommit(name: string): Promise<string> {
  const bare = join(root, `${name}.git`)
  const seed = join(root, `${name}-seed`)
  await runSubprocessOrThrow("git", ["init", "--quiet", "--bare", "-b", "main", bare])
  await initGitRepository(seed)
  await commitFile(seed, "README.md")
  await git(seed, "remote", "add", "origin", bare)
  await git(seed, "push", "--quiet", "origin", "main")
  return bare
}

const LOCAL_SUBMODULE = ["-c", "protocol.file.allow=always", "submodule"] as const

/** bare の remote の clone `repo`。`submodule` ならサブモジュール `vendor/sub` を入れてから clone する。 */
async function cloneWithRemote(options: { readonly submodule?: boolean } = {}): Promise<string> {
  const remote = await bareWithCommit("remote")
  if (options.submodule === true) {
    const seed = join(root, "remote-seed")
    await git(seed, ...LOCAL_SUBMODULE, "add", "--quiet", await bareWithCommit("sub"), "vendor/sub")
    await git(seed, "commit", "--quiet", "-m", "サブモジュール")
    await git(seed, "push", "--quiet", "origin", "main")
  }
  const repo = join(root, "repo")
  await runSubprocessOrThrow("git", ["clone", "--quiet", remote, repo])
  await configureRepository(repo)
  return repo
}

/** 上流の無い枝 `name` の作業ツリー。`detach` なら枝を作らない。 */
async function addWorktree(
  repo: string,
  name: string,
  options: { readonly detach?: boolean; readonly submodule?: boolean } = {},
): Promise<RemovalTarget> {
  const path = join(root, name)
  const branch = options.detach === true ? ["--detach"] : ["--no-track", "-b", name]
  await git(repo, "worktree", "add", "--quiet", ...branch, path, "origin/main")
  if (options.submodule === true) {
    await git(path, ...LOCAL_SUBMODULE, "update", "--init", "--quiet")
    await configureRepository(join(path, "vendor/sub"))
  }
  return { repository: repo, path, ...(options.detach === true ? {} : { branch: name }) }
}

async function hasBranch(repo: string, name: string): Promise<boolean> {
  const ref = `refs/heads/${name}`
  const { exitCode } = await runSubprocess("git", ["rev-parse", "--verify", "--quiet", ref], {
    cwd: repo,
  })
  return exitCode === 0
}

const inspectGit = (target: RemovalTarget) => inspectWorktreeGit(target, process.env)

type OpenSession = InspectedSession & { readonly cwd: string }

const sessionAt = (slot: number, cwd: string): OpenSession => ({
  slot: checkedSessionSlot(slot),
  cwd,
  status: "working",
})

/** 本物の `git` で動く、消す頼みの受け手。閉じたセッションは開いている並びから外れる。 */
function start(
  repo: string,
  opened: readonly OpenSession[] = [],
  overrides: Partial<WorktreeRemovalPorts> = {},
) {
  const activities = createWorktreeActivities()
  const facts = {
    creationsOf: activities.creationsOf,
    ownCheckout: "/架空/サーバ",
    home: "/架空のホーム",
  }
  const tools = { tw: join(root, "無い-tw"), env: process.env }
  const closed: SessionSlot[] = []
  const ports: WorktreeRemovalPorts = {
    activities,
    readRepositories: async () => (await readWorktreeList([repo], [], tools, facts)).repositories,
    ownCheckout: facts.ownCheckout,
    inspectGit,
    readSessions: () => Promise.resolve(opened.filter(({ slot }) => !closed.includes(slot))),
    closeSession: (slot) => {
      closed.push(slot)
      return Promise.resolve()
    },
    closeTimeoutMs: 10_000,
    remove: (removal) => removeWorktreeGit(removal, process.env),
    ...overrides,
  }
  return {
    activities,
    closed,
    inspected: async (path: string): Promise<WorktreeInspection> => {
      const reply = await inspectWorktree(path, ports)
      if (reply.kind === "refused") {
        throw new Error(reply.reason)
      }
      return reply.inspection
    },
    remove: (path: string, { seen }: WorktreeInspection, discard = false) =>
      removeWorktree({ path, discard, seen }, ports),
  }
}

const UNSEEN: WorktreeInspection = {
  checks: [],
  blocked: false,
  submitLabel: "削除",
  seen: { uncommittedDigest: "", uncommittedCount: 0, sessions: [] },
}

describe("inspectWorktreeGit", () => {
  it("変更と未追跡のファイルを項目ごとに数え、ダイジェストは項目の増減で変わる", async () => {
    const repo = await cloneWithRemote()
    const target = await addWorktree(repo, "作業-2")
    const clean = await inspectGit(target)
    writeFileSync(join(target.path, "README.md"), "書き換えた")
    mkdirSync(join(target.path, "src"))
    writeFileSync(join(target.path, "src", "a.ts"), "")
    const dirty = await inspectGit(target)
    writeFileSync(join(target.path, "src", "b.ts"), "")
    const dirtier = await inspectGit(target)

    expect(dirty.uncommitted).toMatchObject({
      kind: "read",
      entries: [
        { status: " M", path: "README.md" },
        { status: "??", path: "src/a.ts" },
      ],
    })
    const digests = [clean, dirty, dirtier, await inspectGit(target)].map(({ uncommitted }) =>
      uncommitted.kind === "read" ? uncommitted.digest : "読めない",
    )
    expect(new Set(digests).size).toBe(3)
    expect(digests[3]).toBe(digests[2])
  })

  it("3件積んで2件を origin の枝へ送ると、既定のブランチに無いコミットは 3、push していないのは 1", async () => {
    const repo = await cloneWithRemote()
    const target = await addWorktree(repo, "作業-2")
    for (const name of ["1.txt", "2.txt", "3.txt"]) {
      await commitFile(target.path, name)
    }
    await git(target.path, "push", "--quiet", "origin", "HEAD~1:refs/heads/作業-2")

    expect(await inspectGit(target)).toMatchObject({
      defaultBranch: "main",
      commits: { kind: "read", ahead: 3, unpushed: 1 },
      branch: { kind: "unmerged", name: "作業-2" },
    })
  })

  it("origin の無いリポジトリは unpushed を持たない", async () => {
    const repository = join(root, "solo")
    await initGitRepository(repository)
    await commitFile(repository, "README.md")
    const path = join(root, "solo-2")
    await git(repository, "worktree", "add", "--quiet", "-b", "solo-2", path)
    await commitFile(path, "x.txt")

    expect((await inspectGit({ repository, path, branch: "solo-2" })).commits).toEqual({
      kind: "read",
      ahead: 1,
    })
  })

  it("初期化したサブモジュールの、remote に無いコミットを数え、初期化していないものは数えない", async () => {
    const repo = await cloneWithRemote({ submodule: true })
    const bare = await addWorktree(repo, "作業-2")
    const target = await addWorktree(repo, "作業-3", { submodule: true })
    await commitFile(join(target.path, "vendor/sub"), "local.txt")

    expect((await inspectGit(bare)).submodules).toEqual({
      kind: "read",
      initialized: 0,
      unpushed: [],
    })
    expect((await inspectGit(target)).submodules).toEqual({
      kind: "read",
      initialized: 1,
      unpushed: [{ path: "vendor/sub", count: 1 }],
    })
  })

  it("git の外のパスは、未コミット・コミット・サブモジュールを読めない", async () => {
    const repository = await cloneWithRemote()
    const path = join(root, "outside")
    mkdirSync(path)

    expect(await inspectGit({ repository, path })).toMatchObject({
      uncommitted: { kind: "unreadable" },
      commits: { kind: "unreadable" },
      submodules: { kind: "unreadable" },
    })
  })
})

describe("removeWorktree", () => {
  it("マージ済みの作業ツリーは、中のセッションを閉じてから、ブランチと一緒に消す", async () => {
    const repo = await cloneWithRemote()
    const { path } = await addWorktree(repo, "作業-2")
    await commitFile(path, "done.txt")
    await git(repo, "merge", "--quiet", "--ff-only", "作業-2")
    const { inspected, remove, closed } = start(repo, [
      sessionAt(1, path),
      sessionAt(2, join(path, "src")),
      sessionAt(3, repo),
    ])

    expect(await remove(path, await inspected(path))).toEqual({ kind: "removed" })

    expect(closed).toEqual([1, 2])
    expect(existsSync(path)).toBe(false)
    expect(await hasBranch(repo, "作業-2")).toBe(false)
  })

  it("マージしていないブランチは、作業ツリーを消しても残して知らせる", async () => {
    const repo = await cloneWithRemote()
    const { path } = await addWorktree(repo, "作業-2")
    await commitFile(path, "wip.txt")
    const { inspected, remove } = start(repo)

    expect(await remove(path, await inspected(path))).toEqual({
      kind: "removed",
      notice: "ブランチ 作業-2 は残した（main にマージしていない）",
    })

    expect(existsSync(path)).toBe(false)
    expect(await hasBranch(repo, "作業-2")).toBe(true)
  })

  it("origin の既定のブランチにだけマージしたブランチは、git branch -d が断って残る", async () => {
    const repo = await cloneWithRemote()
    const { path } = await addWorktree(repo, "作業-2")
    await commitFile(path, "remote-only.txt")
    await git(path, "push", "--quiet", "origin", "作業-2:main")
    const { inspected, remove } = start(repo)

    expect(await remove(path, await inspected(path))).toMatchObject({
      kind: "removed",
      notice: expect.stringContaining("not fully merged"),
    })

    expect(existsSync(path)).toBe(false)
    expect(await hasBranch(repo, "作業-2")).toBe(true)
  })

  it("未コミットの変更は、捨てる同意があるときだけ消す", async () => {
    const repo = await cloneWithRemote()
    const { path } = await addWorktree(repo, "作業-2")
    writeFileSync(join(path, "未保存.txt"), "")
    const { inspected, remove, closed } = start(repo, [sessionAt(1, path)])
    const inspection = await inspected(path)

    expect(await remove(path, inspection)).toMatchObject({
      kind: "kept",
      reason: "未コミットの変更（1 ファイル）を捨てる同意が無いので消さない",
    })
    expect(closed).toEqual([])
    expect(existsSync(path)).toBe(true)

    expect(await remove(path, inspection, true)).toEqual({ kind: "removed" })
    expect(existsSync(path)).toBe(false)
  })

  it("初期化したサブモジュールがあっても、きれいなら同意なしで消す", async () => {
    const repo = await cloneWithRemote({ submodule: true })
    const { path } = await addWorktree(repo, "作業-2", { submodule: true })
    const { inspected, remove } = start(repo)

    expect(await remove(path, await inspected(path))).toEqual({ kind: "removed" })
    expect(existsSync(path)).toBe(false)
  })

  it("どのブランチにも無いコミットがある detached HEAD は、同意があっても消さない", async () => {
    const repo = await cloneWithRemote()
    const { path } = await addWorktree(repo, "切り離し", { detach: true })
    await commitFile(path, "orphan.txt")
    const { inspected, remove, closed } = start(repo, [sessionAt(1, path)])
    const inspection = await inspected(path)

    expect(inspection.blocked).toBe(true)
    expect(await remove(path, inspection, true)).toMatchObject({
      kind: "kept",
      reason: "どのブランチにも無いコミットが 1 件あるので消さない（detached HEAD）",
    })
    expect(closed).toEqual([])
    expect(existsSync(path)).toBe(true)
  })

  it("サブモジュールに remote に無いコミットがあれば、同意があっても消さない", async () => {
    const repo = await cloneWithRemote({ submodule: true })
    const { path } = await addWorktree(repo, "作業-2", { submodule: true })
    await commitFile(join(path, "vendor/sub"), "local.txt")
    const { inspected, remove } = start(repo)

    expect(await remove(path, await inspected(path), true)).toMatchObject({
      kind: "kept",
      reason: "サブモジュールに remote に無いコミットがあるので消さない（vendor/sub 1 件）",
    })
    expect(existsSync(path)).toBe(true)
  })

  it("検査のあとに未コミットの変更かセッションが変わっていれば、新しい検査を返して止まる", async () => {
    const repo = await cloneWithRemote()
    const { path } = await addWorktree(repo, "作業-2")
    const seen = await start(repo).inspected(path)
    const { remove, closed } = start(repo, [sessionAt(1, path)])

    expect(await remove(path, seen, true)).toMatchObject({
      kind: "kept",
      reason: expect.stringContaining("作業ツリーのセッションが、検査のあとに変わった"),
      inspection: { seen: { sessions: [{ slot: 1, status: "working" }] } },
    })
    writeFileSync(join(path, "あとから.txt"), "")
    expect(await remove(path, seen, true)).toMatchObject({
      kind: "kept",
      reason: expect.stringContaining("検査のあとに変わった（0 → 1 ファイル）"),
      inspection: { seen: { uncommittedCount: 1 } },
    })
    expect(closed).toEqual([])
    expect(existsSync(path)).toBe(true)
  })

  it("セッションが閉じるあいだに書いた変更は捨てず、作業ツリーを残す", async () => {
    const repo = await cloneWithRemote()
    const { path } = await addWorktree(repo, "作業-2")
    const closed = { done: false }
    const { inspected, remove } = start(repo, [], {
      readSessions: () => Promise.resolve(closed.done ? [] : [sessionAt(1, path)]),
      closeSession: () => {
        writeFileSync(join(path, "終わり際.txt"), "")
        closed.done = true
        return Promise.resolve()
      },
    })

    expect(await remove(path, await inspected(path), true)).toMatchObject({
      kind: "kept",
      reason: expect.stringMatching(/^セッションは閉じた。未コミットの変更が/u),
    })
    expect(existsSync(join(path, "終わり際.txt"))).toBe(true)
  })

  it("セッションが時間内に閉じ終わらなければ消さない", async () => {
    const repo = await cloneWithRemote()
    const { path } = await addWorktree(repo, "作業-2")
    const { inspected, remove } = start(repo, [sessionAt(1, path)], {
      closeSession: () => new Promise(() => {}),
      closeTimeoutMs: 10,
    })

    expect(await remove(path, await inspected(path))).toMatchObject({
      kind: "kept",
      reason: "セッションが閉じ終わらなかったので消さなかった",
    })
    expect(existsSync(path)).toBe(true)
  })

  it("中でセッションを起こしている途中は断り、起き終われば消せる", async () => {
    const repo = await cloneWithRemote()
    const { path } = await addWorktree(repo, "作業-2")
    const { activities, inspected, remove } = start(repo)
    const inspection = await inspected(path)
    const release = activities.occupyForOpening(join(path, "src"))

    expect(await remove(path, inspection)).toMatchObject({
      kind: "kept",
      reason: expect.stringContaining("セッションを起こす・作る・消すのどれかの途中"),
    })
    expect(existsSync(path)).toBe(true)

    release?.()
    expect(await remove(path, inspection)).toEqual({ kind: "removed" })
  })

  it("消しているあいだは、その作業ツリーにセッションを起こせず、終われば占有を解く", async () => {
    const repo = await cloneWithRemote()
    const { path } = await addWorktree(repo, "作業-2")
    const during: boolean[] = []
    const { activities, inspected, remove } = start(repo, [], {
      remove: () => {
        during.push(activities.occupyForOpening(path) === undefined)
        return Promise.resolve({ kind: "failed", message: "架空の失敗" })
      },
    })

    expect(await remove(path, await inspected(path))).toMatchObject({
      kind: "kept",
      reason: "作業ツリーを消せなかった: 架空の失敗",
    })
    expect(during).toEqual([true])
    expect(activities.occupyForOpening(path)).toBeDefined()
  })

  it.each([
    { name: "本体のチェックアウト", at: "repo", reason: "本体のチェックアウトは消さない" },
    { name: "一覧に無いパス", at: "repo-seed", reason: "並べている作業ツリーでない" },
  ])("$name は断る", async ({ at, reason }) => {
    const repo = await cloneWithRemote()
    const { remove } = start(repo)

    expect(await remove(join(root, at), UNSEEN, true)).toEqual({
      kind: "kept",
      reason: expect.stringContaining(reason),
    })
    expect(existsSync(repo)).toBe(true)
  })
})
