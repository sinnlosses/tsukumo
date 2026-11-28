import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  listCommitsSince,
  listRecentCommits,
  readHeadCommit,
} from "../../../../src/server/repository/adapter/recent-commit.ts"
import { runSubprocessOrThrow } from "../../../fixture/subprocess.ts"

// ここは本物の `git` を一時のリポジトリで起こす（打つ引数と出力の割り方そのものが検査の対象）。

const IDENTITY = ["-c", "user.name=架空", "-c", "user.email=fictional@example.invalid"]

async function commitOn(repository: string, date: string, file: string): Promise<void> {
  const env = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }
  mkdirSync(join(repository, "dir"), { recursive: true })
  writeFileSync(join(repository, file), `${date}\n`)
  await runSubprocessOrThrow("git", ["add", file], { cwd: repository, env })
  await runSubprocessOrThrow("git", [...IDENTITY, "commit", "--quiet", "-m", "架空"], {
    cwd: repository,
    env,
  })
}

describe("listRecentCommits", () => {
  it("日と相対パスを新しい順で返す", async () => {
    const repository = mkdtempSync(join(tmpdir(), "tsukumo-recent-commit-"))
    await runSubprocessOrThrow("git", ["init", "--quiet"], { cwd: repository })
    await commitOn(repository, "2026-11-01T12:00:00+0000", "dir/one.txt")
    await commitOn(repository, "2026-11-02T12:00:00+0000", "dir/two.txt")

    expect(await listRecentCommits(repository, "2026-10-01")).toEqual({
      kind: "read",
      commits: [
        { date: "2026-11-02", paths: ["dir/two.txt"] },
        { date: "2026-11-01", paths: ["dir/one.txt"] },
      ],
    })
  })

  it("git のリポジトリでないディレクトリでは uncounted を返す", async () => {
    const plain = mkdtempSync(join(tmpdir(), "tsukumo-recent-commit-plain-"))

    expect(await listRecentCommits(plain, "2026-10-01")).toEqual({ kind: "uncounted" })
  })
})

async function headOf(repository: string): Promise<string> {
  const read = await readHeadCommit(repository)
  if (read.kind !== "read") {
    throw new Error("HEAD を読めなかった")
  }
  return read.sha
}

describe("listCommitsSince", () => {
  it("基準の次から HEAD までの commit を新しい順に返す", async () => {
    const repository = mkdtempSync(join(tmpdir(), "tsukumo-since-base-"))
    await runSubprocessOrThrow("git", ["init", "--quiet"], { cwd: repository })
    await commitOn(repository, "2026-11-01T12:00:00+0000", "dir/one.txt")
    const base = await headOf(repository)
    await commitOn(repository, "2026-11-02T12:00:00+0000", "dir/two.txt")
    await commitOn(repository, "2026-11-03T12:00:00+0000", "dir/three.txt")

    expect(await listCommitsSince(repository, base)).toEqual({
      kind: "read",
      commits: [
        { date: "2026-11-03", paths: ["dir/three.txt"] },
        { date: "2026-11-02", paths: ["dir/two.txt"] },
      ],
    })
  })

  it("基準が HEAD と同じなら commit は空", async () => {
    const repository = mkdtempSync(join(tmpdir(), "tsukumo-since-head-"))
    await runSubprocessOrThrow("git", ["init", "--quiet"], { cwd: repository })
    await commitOn(repository, "2026-11-01T12:00:00+0000", "dir/one.txt")

    expect(await listCommitsSince(repository, await headOf(repository))).toEqual({
      kind: "read",
      commits: [],
    })
  })

  it("基準が祖先でない（別の枝・消えた commit）ときは not-ancestor", async () => {
    const repository = mkdtempSync(join(tmpdir(), "tsukumo-since-branch-"))
    await runSubprocessOrThrow("git", ["init", "--quiet"], { cwd: repository })
    await commitOn(repository, "2026-11-01T12:00:00+0000", "dir/one.txt")
    await runSubprocessOrThrow("git", ["switch", "--quiet", "-c", "other"], { cwd: repository })
    await commitOn(repository, "2026-11-02T12:00:00+0000", "dir/two.txt")
    const otherTip = await headOf(repository)
    await runSubprocessOrThrow("git", ["switch", "--quiet", "-"], { cwd: repository })
    await commitOn(repository, "2026-11-03T12:00:00+0000", "dir/three.txt")

    expect(await listCommitsSince(repository, otherTip)).toEqual({ kind: "not-ancestor" })
    expect(await listCommitsSince(repository, "0".repeat(40))).toEqual({ kind: "not-ancestor" })
  })

  it("git のリポジトリでないディレクトリでは uncounted", async () => {
    const plain = mkdtempSync(join(tmpdir(), "tsukumo-since-plain-"))

    expect(await listCommitsSince(plain, "0".repeat(40))).toEqual({ kind: "uncounted" })
  })
})
