// 公開する内容の照合を、使い捨てリポジトリと架空の環境変数で入口を起こして確かめる。

import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

import { beforeEach, describe, expect, test } from "vitest"

import { runSubprocess, runSubprocessOrThrow } from "../../fixture/subprocess.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const ENTRY = fileURLToPath(new URL("../../../scripts/dev/night-public-check.ts", import.meta.url))
const GIT_LOAD_TIMEOUT_MS = 20_000
// 環境変数 `HOME` としては照合されないように、16字未満にする。
const HOME = "/home/fake-user"
const SECRET = "fake-value-0123456789"
const MULTILINE = "fake-first-line\nfake-second-line"
const SHORT = "fake-15-letters"

describe("night-public-check", { timeout: GIT_LOAD_TIMEOUT_MS }, () => {
  const tempDir = useTempDir("night-public-check")
  const root = () => join(tempDir(), "repo")
  // 実行中の環境の値が判定に混ざらないように、引き継ぐのは PATH だけ。
  const environment = {
    PATH: process.env["PATH"],
    HOME,
    FAKE_SECRET: SECRET,
    FAKE_MULTILINE: MULTILINE,
    FAKE_SHORT: SHORT,
    GIT_AUTHOR_NAME: "test",
    GIT_AUTHOR_EMAIL: "t@example.com",
    GIT_COMMITTER_NAME: "test",
    GIT_COMMITTER_EMAIL: "t@example.com",
  }

  const git = async (...args: readonly string[]) =>
    (await runSubprocessOrThrow("git", args, { cwd: root(), env: environment })).trim()
  const check = (...args: readonly string[]) =>
    runSubprocess(process.execPath, [ENTRY, ...args], { cwd: root(), env: environment })

  async function commitFile(path: string, content: string, ...messages: readonly string[]) {
    writeFileSync(join(root(), path), content)
    await git("add", ".")
    await git("commit", "--quiet", ...messages.flatMap((message) => ["-m", message]))
    return git("rev-parse", "--short", "HEAD")
  }

  beforeEach(async () => {
    mkdirSync(root())
    await git("init", "--quiet", "--initial-branch=main")
    await commitFile("base.txt", `${SECRET}\n`, "base")
    await git("switch", "--quiet", "--create", "night")
  })

  test("該当が無ければ、何も出さずに成功する", async () => {
    await commitFile("a.txt", `${SHORT}\nsrc${HOME}.ts\n${HOME}2\n`, "追加")

    expect(await check("main")).toEqual({ exitCode: 0, stdout: "", stderr: "" })
  })

  test("追加した行は、後のコミットで消していても、ファイル名と種類だけで出る", async () => {
    await commitFile("a.txt", `key = ${SECRET}\nsee ${HOME}/x\n`, "追加")
    await commitFile("b.txt", `${MULTILINE}\n`, "複数行の値")
    await commitFile("a.txt", "消した\n", "削除")

    const result = await check("main")

    expect(result.exitCode).toBe(1)
    expect(result.stdout.trimEnd().split("\n").toSorted()).toEqual([
      "a.txt\tFAKE_SECRET",
      "a.txt\tホームのパス",
      "b.txt\tFAKE_MULTILINE",
    ])
  })

  test("コミットの本文は、短いハッシュで出る", async () => {
    const sha = await commitFile("a.txt", "a\n", "追加", `値は ${SECRET}`)

    const result = await check("main")

    expect(result).toMatchObject({ exitCode: 1, stdout: `${sha}\tFAKE_SECRET\n` })
  })

  test("--text-file のファイルは、ディレクトリを落とした名前で出る", async () => {
    const body = join(tempDir(), "body.md")
    writeFileSync(body, `本文 \`${HOME}\` と ${SECRET}\n`)

    const result = await check("main", "--text-file", body)

    expect(result.exitCode).toBe(1)
    expect(result.stdout).toBe("body.md\tFAKE_SECRET\nbody.md\tホームのパス\n")
  })

  test("基点が読めなければ、成功にしない", async () => {
    const result = await check("no-such-commit")

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain("基点")
  })
})
