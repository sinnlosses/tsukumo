// 作業ツリーの口の git の実装の検査と削除を、一時ディレクトリに作った bare の remote とその clone で動かし、検査の値・消えた作業ツリーと枝を外から見る。
// orca は、呼ばれた引数を書き残す偽物を PATH の先頭に置く。

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

import { createGitWorktrees } from "../../../scripts/hub/worktree-git.ts"
import type { WorktreeTarget } from "../../../scripts/hub/worktree-inspect.ts"
import { git, initGitRepository } from "../../fixture/git-repository.ts"
import { runSubprocess, runSubprocessOrThrow } from "../../fixture/subprocess.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const dir = useTempDir("worktree-git-remove")

const worktrees = createGitWorktrees()

function orcaCalls(): string {
  return join(dir(), "bin", "orca.calls")
}

beforeEach(() => {
  const bin = join(dir(), "bin")
  mkdirSync(bin)
  writeFileSync(join(bin, "orca"), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${orcaCalls()}'\n`)
  chmodSync(join(bin, "orca"), 0o755)
  vi.stubEnv("PATH", `${bin}:${process.env.PATH ?? ""}`)
})

afterEach(() => {
  vi.unstubAllEnvs()
  if (existsSync(orcaCalls())) {
    throw new Error(`orca が呼ばれた: ${readFileSync(orcaCalls(), "utf8")}`)
  }
})

/** 利用者の git の設定（作者・署名・フック）に左右されないよう、リポジトリの設定で上書きする。 */
async function configureRepository(path: string): Promise<void> {
  await git(path, "config", "user.name", "tsukumo-test")
  await git(path, "config", "user.email", "tsukumo-test@example.invalid")
  await git(path, "config", "commit.gpgsign", "false")
  await git(path, "config", "core.hooksPath", "/dev/null")
}

async function commitFile(repository: string, name: string, content = name): Promise<void> {
  writeFileSync(join(repository, name), content)
  await git(repository, "add", name)
  await git(repository, "commit", "--quiet", "-m", name)
}

async function bareWithCommit(name: string): Promise<string> {
  const bare = join(dir(), `${name}.git`)
  const seed = join(dir(), `${name}-seed`)
  await runSubprocessOrThrow("git", ["init", "--quiet", "--bare", "-b", "main", bare])
  await initGitRepository(seed)
  await commitFile(seed, "README.md")
  await git(seed, "remote", "add", "origin", bare)
  await git(seed, "push", "--quiet", "origin", "main")
  return bare
}

/** bare の remote（既定のブランチ main）の clone `repo`。`submodule` ならサブモジュール `vendor/sub` を入れてから clone する。 */
async function cloneWithRemote(options: { readonly submodule?: boolean } = {}): Promise<string> {
  const remote = await bareWithCommit("remote")
  if (options.submodule === true) {
    const sub = await bareWithCommit("sub")
    const seed = join(dir(), "remote-seed")
    await git(
      seed,
      "-c",
      "protocol.file.allow=always",
      "submodule",
      "add",
      "--quiet",
      sub,
      "vendor/sub",
    )
    await git(seed, "commit", "--quiet", "-m", "サブモジュール")
    await git(seed, "push", "--quiet", "origin", "main")
  }
  const repo = join(dir(), "repo")
  await runSubprocessOrThrow("git", ["clone", "--quiet", remote, repo])
  await configureRepository(repo)
  return repo
}

/** 上流の無い枝 `name` の作業ツリーを `wt/<name>` に作る。`detach` なら枝を作らない。 */
async function addWorktree(
  repo: string,
  name: string,
  options: { readonly detach?: boolean; readonly submodule?: boolean } = {},
): Promise<WorktreeTarget> {
  const path = join(dir(), "wt", name)
  await git(
    repo,
    "worktree",
    "add",
    "--quiet",
    ...(options.detach === true ? ["--detach"] : ["--no-track", "-b", name]),
    path,
    "origin/main",
  )
  if (options.submodule === true) {
    await git(path, "-c", "protocol.file.allow=always", "submodule", "update", "--init", "--quiet")
    await configureRepository(join(path, "vendor/sub"))
  }
  return { repositoryCwd: repo, path, ...(options.detach === true ? {} : { branch: name }) }
}

async function listedWorktrees(repo: string): Promise<string> {
  return runSubprocessOrThrow("git", ["worktree", "list", "--porcelain"], { cwd: repo })
}

async function hasBranch(repo: string, name: string): Promise<boolean> {
  const result = await runSubprocess(
    "git",
    ["rev-parse", "--verify", "--quiet", `refs/heads/${name}`],
    {
      cwd: repo,
    },
  )
  return result.exitCode === 0
}

describe("createGitWorktrees の inspect と remove", () => {
  test("本体の main に早送りで入れた枝はマージ済みで、消すと作業ツリーも枝も消える", async () => {
    const repo = await cloneWithRemote()
    const target = await addWorktree(repo, "repo-2")
    await commitFile(target.path, "done.txt")
    await git(repo, "merge", "--quiet", "--ff-only", "repo-2")

    const inspection = await worktrees.inspect(target)

    expect(inspection).toEqual({
      defaultBranch: "main",
      uncommitted: { kind: "ok", entries: [] },
      commits: { kind: "ok", ahead: 0, unpushed: 0 },
      branch: { kind: "merged", name: "repo-2", base: "main", inHead: true },
      submodules: { kind: "ok", paths: [], unpushed: [] },
    })
    expect(
      await worktrees.remove({
        repositoryCwd: repo,
        path: target.path,
        force: false,
        branch: "repo-2",
      }),
    ).toEqual({ kind: "removed" })
    expect(await listedWorktrees(repo)).not.toContain("repo-2")
    expect(await hasBranch(repo, "repo-2")).toBe(false)
  })

  test("変更と未追跡のファイルは項目ごとに数え、force なしでは消えず、force なら消える", async () => {
    const repo = await cloneWithRemote()
    const target = await addWorktree(repo, "repo-2")
    writeFileSync(join(target.path, "README.md"), "書き換えた")
    mkdirSync(join(target.path, "src"))
    mkdirSync(join(target.path, "docs"))
    writeFileSync(join(target.path, "src", "a.ts"), "")
    writeFileSync(join(target.path, "src", "b.ts"), "")
    writeFileSync(join(target.path, "docs", "c.txt"), "")

    const inspection = await worktrees.inspect(target)
    const removal = { repositoryCwd: repo, path: target.path }

    expect(inspection.uncommitted).toEqual({
      kind: "ok",
      entries: [
        { status: " M", path: "README.md" },
        { status: "??", path: "docs/c.txt" },
        { status: "??", path: "src/a.ts" },
        { status: "??", path: "src/b.ts" },
      ],
    })
    const refused = await worktrees.remove({ ...removal, force: false })
    expect(refused.kind === "failed" ? refused.message : "").toContain(
      "contains modified or untracked files",
    )
    expect(existsSync(target.path)).toBe(true)
    expect(await worktrees.remove({ ...removal, force: true })).toEqual({ kind: "removed" })
    expect(existsSync(target.path)).toBe(false)
  })

  test("3件積んで2件を origin の枝へ送ると ahead 3・unpushed 1 の未マージで、消しても枝は残る", async () => {
    const repo = await cloneWithRemote()
    const target = await addWorktree(repo, "repo-2")
    await commitFile(target.path, "1.txt")
    await commitFile(target.path, "2.txt")
    await commitFile(target.path, "3.txt")
    await git(target.path, "push", "--quiet", "origin", "HEAD~1:refs/heads/repo-2")

    const inspection = await worktrees.inspect(target)

    expect(inspection.commits).toEqual({ kind: "ok", ahead: 3, unpushed: 1 })
    expect(inspection.branch).toEqual({ kind: "unmerged", name: "repo-2" })
    expect(
      await worktrees.remove({ repositoryCwd: repo, path: target.path, force: false }),
    ).toEqual({ kind: "removed" })
    expect(await hasBranch(repo, "repo-2")).toBe(true)
  })

  test("origin の無いリポジトリは unpushed を持たない", async () => {
    const repo = join(dir(), "solo")
    await initGitRepository(repo)
    await commitFile(repo, "README.md")
    const path = join(dir(), "wt", "solo-2")
    await git(repo, "worktree", "add", "--quiet", "-b", "solo-2", path)
    await commitFile(path, "x.txt")

    const inspection = await worktrees.inspect({ repositoryCwd: repo, path, branch: "solo-2" })

    expect(inspection.commits).toEqual({ kind: "ok", ahead: 1 })
    expect(inspection.branch).toEqual({ kind: "unmerged", name: "solo-2" })
  })

  test("origin/main にだけマージした枝はマージ済みだが本体の HEAD に無く、git branch -d が断って枝が残る", async () => {
    const repo = await cloneWithRemote()
    const target = await addWorktree(repo, "repo-5")
    await commitFile(target.path, "remote-only.txt")
    await git(target.path, "push", "--quiet", "origin", "repo-5:main")

    const inspection = await worktrees.inspect(target)
    const outcome = await worktrees.remove({
      repositoryCwd: repo,
      path: target.path,
      force: false,
      branch: "repo-5",
    })

    expect(inspection.branch).toEqual({
      kind: "merged",
      name: "repo-5",
      base: "origin/main",
      inHead: false,
    })
    expect(outcome.kind).toBe("removed")
    expect(outcome.kind === "removed" ? outcome.branchRefusal : "").toContain("not fully merged")
    expect(existsSync(target.path)).toBe(false)
    expect(await hasBranch(repo, "repo-5")).toBe(true)
  })

  test("既定のブランチの名前の枝の作業ツリーは default", async () => {
    const repo = await cloneWithRemote()

    const inspection = await worktrees.inspect({ repositoryCwd: repo, path: repo, branch: "main" })

    expect(inspection.branch).toEqual({ kind: "default", name: "main" })
  })

  test.each([
    ["作ったまま", 0, 0],
    ["コミットを1つ積んだ", 1, 1],
  ])(
    "detached HEAD を%sなら、どのブランチにも無いコミットは %i 件",
    async (_name, commits, orphans) => {
      const repo = await cloneWithRemote()
      const target = await addWorktree(repo, "detached", { detach: true })
      if (commits > 0) {
        await commitFile(target.path, "orphan.txt")
      }

      const inspection = await worktrees.inspect(target)

      expect(inspection.branch).toEqual({
        kind: "detached",
        orphans: { kind: "ok", count: orphans },
      })
    },
  )

  test("初期化したサブモジュールはきれいでも force なしでは消えず、force なら消える", async () => {
    const repo = await cloneWithRemote({ submodule: true })
    const target = await addWorktree(repo, "repo-3", { submodule: true })

    const inspection = await worktrees.inspect(target)
    const removal = { repositoryCwd: repo, path: target.path }

    expect(inspection.uncommitted).toEqual({ kind: "ok", entries: [] })
    expect(inspection.submodules).toEqual({ kind: "ok", paths: ["vendor/sub"], unpushed: [] })
    const refused = await worktrees.remove({ ...removal, force: false })
    expect(refused.kind === "failed" ? refused.message : "").toContain("containing submodules")
    expect(await worktrees.remove({ ...removal, force: true })).toEqual({ kind: "removed" })
    expect(existsSync(target.path)).toBe(false)
  })

  test("サブモジュールに積んで外側にもコミットすると、未コミットは無くサブモジュールの remote に無いコミットが1件", async () => {
    const repo = await cloneWithRemote({ submodule: true })
    const target = await addWorktree(repo, "repo-3", { submodule: true })
    await commitFile(join(target.path, "vendor/sub"), "local.txt")
    await git(target.path, "add", "vendor/sub")
    await git(target.path, "commit", "--quiet", "-m", "サブモジュールを進めた")

    const inspection = await worktrees.inspect(target)

    expect(inspection.uncommitted).toEqual({ kind: "ok", entries: [] })
    expect(inspection.submodules).toEqual({
      kind: "ok",
      paths: ["vendor/sub"],
      unpushed: [{ path: "vendor/sub", count: 1 }],
    })
  })

  test("初期化していないサブモジュールは数えない", async () => {
    const repo = await cloneWithRemote({ submodule: true })
    const target = await addWorktree(repo, "repo-4")

    const inspection = await worktrees.inspect(target)

    expect(inspection.submodules).toEqual({ kind: "ok", paths: [], unpushed: [] })
  })

  test("git の外のパスは未コミット・コミット・サブモジュールが読めない", async () => {
    const repo = await cloneWithRemote()
    const outside = join(dir(), "outside")
    mkdirSync(outside)

    const inspection = await worktrees.inspect({ repositoryCwd: repo, path: outside })

    expect(inspection).toMatchObject({
      uncommitted: { kind: "unreadable" },
      commits: { kind: "unreadable" },
      submodules: { kind: "unreadable" },
    })
  })
})
