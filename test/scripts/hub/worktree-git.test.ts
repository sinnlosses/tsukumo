// 作業ツリーの口の git の実装を、一時ディレクトリに作った bare の remote とその clone で動かし、作った作業ツリー・枝・呼ばれたコマンドを外から見る。
// pnpm と orca は、呼ばれた cwd と引数を書き残す偽物を PATH の先頭に置く。

import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import type { PreparationReport, PreparingStep } from "../../../scripts/hub/room-slot.ts"
import type { WorktreeCreation } from "../../../scripts/hub/worktree-create.ts"
import {
  createGitWorktrees,
  isBranchName,
  readCreationChoices,
} from "../../../scripts/hub/worktree-git.ts"
import { git, initGitRepository } from "../../fixture/git-repository.ts"
import { runSubprocess, runSubprocessOrThrow } from "../../fixture/subprocess.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const dir = useTempDir("worktree-git")

function fakeBin(): string {
  return join(dir(), "bin")
}

/** 呼ばれた cwd と引数を `<名前>.calls` に1行ずつ書き、`exitCode` で終わる偽のコマンド。 */
function writeFakeCommand(name: string, exitCode: number): void {
  const path = join(fakeBin(), name)
  writeFileSync(
    path,
    `#!/bin/sh\nprintf '%s %s\\n' "$(pwd -P)" "$*" >> '${join(fakeBin(), `${name}.calls`)}'\nexit ${String(exitCode)}\n`,
  )
  chmodSync(path, 0o755)
}

function callsOf(name: string): readonly string[] {
  const path = join(fakeBin(), `${name}.calls`)
  return existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line !== "")
    : []
}

beforeEach(() => {
  mkdirSync(fakeBin())
  writeFakeCommand("pnpm", 0)
  writeFakeCommand("orca", 0)
  vi.stubEnv("PATH", `${fakeBin()}:${process.env.PATH ?? ""}`)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

async function commitFile(repository: string, name: string, content: string): Promise<void> {
  writeFileSync(join(repository, name), content)
  await git(repository, "add", name)
  await git(repository, "commit", "--quiet", "-m", name)
}

async function headOf(cwd: string): Promise<string> {
  return (await runSubprocessOrThrow("git", ["rev-parse", "HEAD"], { cwd })).trim()
}

/** bare の remote（既定のブランチ main）と、remote へ積む手元 `seed` と、その clone `repo` を作る。 */
async function cloneWithRemote(
  options: { readonly lockfile?: boolean } = {},
): Promise<{ readonly repo: string; readonly seed: string }> {
  const remote = join(dir(), "remote.git")
  const seed = join(dir(), "seed")
  const repo = join(dir(), "repo")
  await runSubprocessOrThrow("git", ["init", "--quiet", "--bare", "-b", "main", remote])
  await initGitRepository(seed)
  await commitFile(seed, "README.md", "最初のコミット")
  if (options.lockfile === true) {
    await commitFile(seed, "pnpm-lock.yaml", "lockfileVersion: '9.0'\n")
  }
  await git(seed, "remote", "add", "origin", remote)
  await git(seed, "push", "--quiet", "origin", "main")
  await runSubprocessOrThrow("git", ["clone", "--quiet", remote, repo])
  await git(repo, "config", "core.hooksPath", "/dev/null")
  return { repo, seed }
}

function creationAt(
  repositoryCwd: string,
  overrides: Partial<WorktreeCreation> = {},
): WorktreeCreation {
  return {
    repositoryCwd,
    name: "repo-2",
    branch: "repo-2",
    base: "main",
    place: join(dir(), "wt", "repo-2"),
    install: true,
    ...overrides,
  }
}

function recordingReport(): {
  readonly report: PreparationReport
  readonly steps: readonly PreparingStep[]
  readonly logs: readonly string[]
} {
  const steps: PreparingStep[] = []
  const logs: string[] = []
  return {
    report: {
      step: (step) => {
        steps.push(step)
      },
      log: (text) => {
        logs.push(text)
      },
      signal: new AbortController().signal,
    },
    steps,
    logs,
  }
}

describe("createGitWorktrees", () => {
  test("fetch した既定のブランチから上流の無い枝で作業ツリーを作り、orca を呼ばない", async () => {
    const { repo, seed } = await cloneWithRemote()
    await commitFile(seed, "later.txt", "clone のあとに remote へ積んだコミット")
    await git(seed, "push", "--quiet", "origin", "main")
    const creation = creationAt(repo)
    const recorder = recordingReport()

    const outcome = await createGitWorktrees().create(creation, recorder.report)

    expect(outcome).toEqual({ kind: "ready" })
    expect(await headOf(creation.place)).toBe(await headOf(seed))
    expect(
      (
        await runSubprocess("git", ["rev-parse", "--abbrev-ref", "repo-2@{upstream}"], {
          cwd: repo,
        })
      ).exitCode,
    ).not.toBe(0)
    expect(recorder.logs.join("")).toContain("$ git fetch origin\n")
    expect(callsOf("orca")).toEqual([])
  })

  test.each([
    ["pnpm-lock.yaml があり、依存を入れる", true, true, true],
    ["pnpm-lock.yaml があり、依存を入れない", true, false, false],
    ["pnpm-lock.yaml が無く、依存を入れる", false, true, false],
  ])(
    "%sなら pnpm install を打つのは %s・%s のとき %s",
    async (_name, lockfile, install, called) => {
      const { repo } = await cloneWithRemote({ lockfile })
      const creation = creationAt(repo, { install })
      const recorder = recordingReport()

      const outcome = await createGitWorktrees().create(creation, recorder.report)

      expect(outcome).toEqual({ kind: "ready" })
      expect(callsOf("pnpm")).toEqual(
        called ? [`${realpathSync(creation.place)} install --frozen-lockfile`] : [],
      )
      expect(recorder.steps).toEqual(called ? ["setup"] : [])
    },
  )

  test("origin の無いリポジトリでは fetch を打たず、手元の main から作る", async () => {
    const repo = join(dir(), "solo")
    await initGitRepository(repo)
    await commitFile(repo, "README.md", "手元だけのコミット")
    const creation = creationAt(repo)
    const recorder = recordingReport()

    const outcome = await createGitWorktrees().create(creation, recorder.report)

    expect(outcome).toEqual({ kind: "ready" })
    expect(await headOf(creation.place)).toBe(await headOf(repo))
    expect(recorder.logs.join("")).not.toContain("git fetch")
  })

  test("origin に届かなければ段 worktree の失敗で git の理由を返し、置き場も枝も作らない", async () => {
    const { repo } = await cloneWithRemote()
    const missing = join(dir(), "無い.git")
    await git(repo, "remote", "set-url", "origin", missing)
    const creation = creationAt(repo)

    const outcome = await createGitWorktrees().create(creation, recordingReport().report)

    expect(outcome).toMatchObject({ kind: "failed", reason: "worktree" })
    expect(outcome.kind === "failed" ? outcome.message : "").toContain(missing)
    expect(existsSync(creation.place)).toBe(false)
    expect(
      (
        await runSubprocess("git", ["rev-parse", "--verify", "--quiet", "refs/heads/repo-2"], {
          cwd: repo,
        })
      ).exitCode,
    ).not.toBe(0)
  })

  test("pnpm install が失敗すると段 setup の失敗になり、作った作業ツリーは残る", async () => {
    writeFakeCommand("pnpm", 1)
    const { repo } = await cloneWithRemote({ lockfile: true })
    const creation = creationAt(repo)
    const recorder = recordingReport()

    const outcome = await createGitWorktrees().create(creation, recorder.report)

    expect(outcome).toMatchObject({ kind: "failed", reason: "setup" })
    expect(recorder.steps).toEqual(["setup"])
    expect(await runSubprocessOrThrow("git", ["worktree", "list"], { cwd: repo })).toContain(
      realpathSync(creation.place),
    )
  })
})

describe("readCreationChoices", () => {
  test("手元と origin のブランチ・origin の有無・既定のブランチ・pnpm-lock.yaml の有無を返す", async () => {
    const { repo, seed } = await cloneWithRemote({ lockfile: true })
    await git(seed, "push", "--quiet", "origin", "main:remote-only")
    await git(repo, "fetch", "--quiet", "origin")
    await git(repo, "branch", "local-only")

    expect(readCreationChoices(repo)).toEqual({
      localBranches: ["local-only", "main"],
      remoteBranches: ["main", "remote-only"],
      hasOrigin: true,
      defaultBranch: "main",
      hasLockfile: true,
    })
  })

  test("origin の無いリポジトリは remote のブランチが無く、既定のブランチは main", async () => {
    const repo = join(dir(), "solo")
    await initGitRepository(repo, "trunk")
    await commitFile(repo, "README.md", "手元だけのコミット")

    expect(readCreationChoices(repo)).toEqual({
      localBranches: ["trunk"],
      remoteBranches: [],
      hasOrigin: false,
      defaultBranch: "main",
      hasLockfile: false,
    })
  })

  test("git の外は undefined", () => {
    expect(readCreationChoices(dir())).toBeUndefined()
  })
})

describe("isBranchName", () => {
  test.each([
    ["tsukumo-6", true],
    ["a/b", true],
    ["ほげ", true],
    ["-x", false],
    ["a b", false],
    ["..", false],
    ["a..b", false],
    ["a~1", false],
    ["x.lock", false],
    ["HEAD", false],
  ])("%s は %s", async (name, expected) => {
    const repo = join(dir(), "repo")
    await initGitRepository(repo)

    expect(isBranchName(name, repo)).toBe(expected)
  })
})
