// 一時ディレクトリの bare の remote とその clone で動かし、作った作業ツリー・枝・呼ばれたコマンドを外から見る。
// pnpm は、呼ばれた cwd と引数を書き残すスクリプトを PATH の先頭に置く。

import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  createWorktree,
  readCreationChoices,
  readCreationFacts,
} from "../../../../src/server/worktree/adapter/worktree-creation.ts"
import { readWorktreeList } from "../../../../src/server/worktree/adapter/worktree-read.ts"
import {
  createWorktreeActivities,
  type WorktreeActivities,
} from "../../../../src/server/worktree/core/worktree-activity.ts"
import { requestWorktreeCreation } from "../../../../src/server/worktree/core/worktree-creation-run.ts"
import type { CreateWorktreeRequest } from "../../../../src/shared/worktree/worktree-creation.ts"
import type { WorktreeRepository } from "../../../../src/shared/worktree/worktree-list.ts"
import { git, initGitRepository } from "../../../fixture/git-repository.ts"
import { runSubprocess, runSubprocessOrThrow } from "../../../fixture/subprocess.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const tempDir = useTempDir("worktree-creation")

let root = ""

beforeEach(() => {
  root = realpathSync(tempDir())
  mkdirSync(join(root, "bin"))
  writeFakePnpm(0)
})

function writeFakePnpm(exitCode: number): void {
  const script = `#!/bin/sh\nprintf '%s %s\\n' "$(pwd -P)" "$*" >> '${join(root, "pnpm.calls")}'\necho '架空の pnpm の理由'\nexit ${String(exitCode)}\n`
  writeFileSync(join(root, "bin", "pnpm"), script, { mode: 0o755 })
}

function pnpmCalls(): readonly string[] {
  const path = join(root, "pnpm.calls")
  return existsSync(path) ? readFileSync(path, "utf8").trim().split("\n") : []
}

const env = () => ({ ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH ?? ""}` })

async function commitFile(repository: string, name: string): Promise<void> {
  writeFileSync(join(repository, name), "架空の中身\n")
  await git(repository, "add", name)
  await git(repository, "commit", "--quiet", "-m", name)
}

async function revisionOf(cwd: string, ref = "HEAD"): Promise<string> {
  return (await runSubprocessOrThrow("git", ["rev-parse", ref], { cwd })).trim()
}

/** bare の remote と、remote へ積む手元 `seed` と、その clone `repo` を作る。 */
async function cloneWithRemote(
  files: readonly string[] = ["README.md"],
): Promise<{ readonly repo: string; readonly seed: string }> {
  const remote = join(root, "remote.git")
  const seed = join(root, "seed")
  const repo = join(root, "repo")
  await runSubprocessOrThrow("git", ["init", "--quiet", "--bare", "-b", "main", remote])
  await initGitRepository(seed)
  for (const file of files) {
    await commitFile(seed, file)
  }
  await git(seed, "remote", "add", "origin", remote)
  await git(seed, "push", "--quiet", "origin", "main")
  await runSubprocessOrThrow("git", ["clone", "--quiet", remote, repo])
  await git(repo, "config", "core.hooksPath", "/dev/null")
  return { repo, seed }
}

async function repositoriesOf(
  repo: string,
  activities: WorktreeActivities,
): Promise<readonly WorktreeRepository[]> {
  const tools = { tw: join(root, "無い-tw"), env: env() }
  const facts = {
    creationsOf: activities.creationsOf,
    ownCheckout: "/架空/サーバ",
    home: "/架空のホーム",
  }
  return (await readWorktreeList([repo], [], tools, facts)).repositories
}

const requestAt = (
  repository: string,
  overrides: Partial<CreateWorktreeRequest> = {},
): CreateWorktreeRequest => ({
  repository,
  name: "repo-2",
  branch: "repo-2",
  base: "main",
  install: true,
  startSession: true,
  ...overrides,
})

/** 本物の `git` で動く頼みの受け手。`addSession` は加えた cwd を覚える。 */
function start(repo: string, addSession: (cwd: string) => Promise<void> = () => Promise.resolve()) {
  const activities = createWorktreeActivities()
  const added: string[] = []
  const failures: unknown[] = []
  const signal = new AbortController().signal
  return {
    activities,
    added,
    failures,
    request: (request: CreateWorktreeRequest) =>
      requestWorktreeCreation(request, {
        activities,
        readRepositories: () => repositoriesOf(repo, activities),
        readFacts: readCreationFacts,
        create: (plan, onStep) => createWorktree(plan, { env: env(), signal, onStep }),
        addSession: async (cwd) => {
          await addSession(cwd)
          added.push(cwd)
        },
        reportFailure: (error) => failures.push(error),
      }),
  }
}

/** 受けた作成が終わるのを待って、失敗ならその理由を返す。 */
async function settled(activities: WorktreeActivities, repo: string): Promise<string | undefined> {
  return vi.waitFor(
    () => {
      const [creation] = activities.creationsOf(repo)
      if (creation?.state.kind === "creating") {
        throw new Error("まだ作っている")
      }
      return creation?.state.message
    },
    { timeout: 20_000 },
  )
}

describe("requestWorktreeCreation", () => {
  it("fetch した元のブランチから上流の無い枝で作り、依存を入れてからセッションを加える", async () => {
    const { repo, seed } = await cloneWithRemote(["README.md", "pnpm-lock.yaml"])
    await commitFile(seed, "あとから.txt")
    await git(seed, "push", "--quiet", "origin", "main")
    const place = join(root, "repo-2")
    const { activities, added, request } = start(repo)

    const reply = await request(requestAt(repo))
    const [creation] = activities.creationsOf(repo)
    expect(reply).toEqual({ kind: "accepted", id: creation?.id, place })
    expect(activities.occupyForOpening(place)).toBeUndefined()
    expect(await settled(activities, repo)).toBeUndefined()

    expect(added).toEqual([place])
    expect(await revisionOf(place)).toBe(await revisionOf(seed))
    expect(pnpmCalls()).toEqual([`${place} install --frozen-lockfile`])
    const upstream = ["rev-parse", "--abbrev-ref", "repo-2@{upstream}"]
    expect((await runSubprocess("git", upstream, { cwd: repo })).exitCode).not.toBe(0)
    expect(activities.occupyForOpening(place)).toBeDefined()
  })

  it("セッションを加えない頼みは、作業ツリーを作って占有を解く", async () => {
    const { repo } = await cloneWithRemote()
    const place = join(root, "repo-2")
    const { activities, added, request } = start(repo)

    await request(requestAt(repo, { startSession: false }))
    await vi.waitFor(() => expect(activities.creationsOf(repo)).toEqual([]), { timeout: 20_000 })

    expect(existsSync(place)).toBe(true)
    expect(added).toEqual([])
    expect(activities.occupyForRemoval(place)).toBeDefined()
  })

  it.each([
    { name: "印が無い", files: ["pnpm-lock.yaml"], install: false },
    { name: "pnpm-lock.yaml が無い", files: ["README.md"], install: true },
  ])("$name なら依存を入れない", async ({ files, install }) => {
    const { repo } = await cloneWithRemote(files)
    const { activities, request, added } = start(repo)

    await request(requestAt(repo, { install }))
    expect(await settled(activities, repo)).toBeUndefined()

    expect(added).toHaveLength(1)
    expect(pnpmCalls()).toEqual([])
  })

  it("origin の無いリポジトリは、fetch せずに手元のブランチから作る", async () => {
    const repo = join(root, "repo")
    await initGitRepository(repo)
    await commitFile(repo, "README.md")
    const { activities, request } = start(repo)

    await request(requestAt(repo))
    expect(await settled(activities, repo)).toBeUndefined()

    expect(await revisionOf(join(root, "repo-2"))).toBe(await revisionOf(repo))
  })

  it("fetch の失敗は git の理由を残し、置き場も枝も作らない", async () => {
    const { repo } = await cloneWithRemote()
    const missing = join(root, "無い.git")
    await git(repo, "remote", "set-url", "origin", missing)
    const { activities, added, request } = start(repo)

    await request(requestAt(repo))
    const message = await settled(activities, repo)

    expect(message).toContain("作業ツリーを作れなかった")
    expect(message).toContain(missing)
    expect(existsSync(join(root, "repo-2"))).toBe(false)
    expect(added).toEqual([])
  })

  it("git worktree add の失敗は、作れなかった理由を残す", async () => {
    const { repo } = await cloneWithRemote()
    await git(repo, "branch", "repo-2/先客")
    const { activities, added, request } = start(repo)

    await request(requestAt(repo))

    expect(await settled(activities, repo)).toContain("作業ツリーを作れなかった")
    expect(added).toEqual([])
  })

  it("依存を入れられなければ理由を残し、作業ツリーは消さず、占有は解く", async () => {
    writeFakePnpm(1)
    const { repo } = await cloneWithRemote(["pnpm-lock.yaml"])
    const place = join(root, "repo-2")
    const { activities, added, request } = start(repo)

    await request(requestAt(repo))
    const message = await settled(activities, repo)

    expect(message).toContain("作業ツリーは残した")
    expect(message).toContain("架空の pnpm の理由")
    expect(existsSync(place)).toBe(true)
    expect(added).toEqual([])
    expect(activities.occupyForOpening(place)).toBeDefined()
  })

  it("セッションを起こせなければ記録の口へ渡し、作業ツリーは残す", async () => {
    const { repo } = await cloneWithRemote()
    const { activities, failures, request } = start(repo, () =>
      Promise.reject(new Error("架空の起動の失敗")),
    )

    await request(requestAt(repo))

    expect(await settled(activities, repo)).toBe("セッションを起こせなかった。作業ツリーは残した")
    expect(failures).toHaveLength(1)
    expect(existsSync(join(root, "repo-2"))).toBe(true)
  })

  it("一覧に無いリポジトリ・使えない名前・既にある置き場・作っている最中の置き場を断る", async () => {
    const { repo } = await cloneWithRemote()
    mkdirSync(join(root, "先客"))
    const { activities, request } = start(repo)
    const refusal = async (overrides: Partial<CreateWorktreeRequest>) => {
      const reply = await request(requestAt(repo, overrides))
      return reply.kind === "refused" ? reply.reason : reply.kind
    }

    expect(await refusal({ repository: root })).toBe(`並べているリポジトリでない: ${root}`)
    expect(await refusal({ name: ".." })).toBe("名前に使えない字がある: ..")
    expect(await refusal({ branch: "@{-1}" })).toBe("ブランチ名に使えない字がある: @{-1}")
    expect(await refusal({ name: "先客" })).toBe(`置き場が既にある: ${join(root, "先客")}`)
    expect(activities.creationsOf(repo)).toEqual([])

    activities.occupyForCreation(join(root, "repo-2"), { name: "repo-2", repository: repo })
    expect(await refusal({})).toBe(
      `同じ置き場に作業ツリーを作っている最中: ${join(root, "repo-2")}`,
    )
  })
})

describe("readCreationChoices", () => {
  it("リポジトリごとに、空いている名前・置き場の親・元のブランチ・依存の有無を返す", async () => {
    const { repo, seed } = await cloneWithRemote(["pnpm-lock.yaml"])
    await git(seed, "push", "--quiet", "origin", "main:remote-only")
    await git(repo, "fetch", "--quiet", "origin")
    await git(repo, "branch", "local-only")
    mkdirSync(join(root, "repo-2"))
    const activities = createWorktreeActivities()
    activities.occupyForCreation(join(root, "repo-3"), { name: "repo-3", repository: repo })

    expect(await readCreationChoices(await repositoriesOf(repo, activities))).toEqual([
      {
        repository: { name: "repo", path: repo },
        name: "repo-4",
        parent: root,
        branches: ["main", "remote-only", "local-only"],
        hasLockfile: true,
      },
    ])
  })

  it("git を読めないリポジトリは並べない", async () => {
    expect(
      await readCreationChoices(await repositoriesOf(root, createWorktreeActivities())),
    ).toEqual([])
  })
})
