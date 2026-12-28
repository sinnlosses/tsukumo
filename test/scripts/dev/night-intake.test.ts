// リモートのブランチの読み取りとコンフリクトの判定を、使い捨てリポジトリで入口を起こして確かめる。

import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

import { beforeEach, describe, expect, test } from "vitest"

import { runSubprocess, runSubprocessOrThrow } from "../../fixture/subprocess.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const ENTRY = fileURLToPath(new URL("../../../scripts/dev/night-intake.ts", import.meta.url))
const GIT_LOAD_TIMEOUT_MS = 20_000
const CHAIN_A = "claude/night-2026-01-02-a"
const CHAIN_B = "claude/night-2026-01-02-b"

/** 本物の `gh` と `tw` を起こさないための偽物。応答のファイルが無ければ失敗する。 */
const FAKE_GH = `#!/bin/sh
cat "$(dirname "$0")/prs.json"
`
const FAKE_TW = `#!/bin/sh
cat "$(dirname "$0")/status"
`

describe("night-intake", { timeout: GIT_LOAD_TIMEOUT_MS }, () => {
  const tempDir = useTempDir("night-intake")
  const root = () => join(tempDir(), "repo")
  const bin = () => join(tempDir(), "bin")
  const environment = () => ({
    ...process.env,
    PATH: `${bin()}:${process.env["PATH"] ?? ""}`,
    GIT_AUTHOR_NAME: "test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "test",
    GIT_COMMITTER_EMAIL: "test@example.com",
  })

  const git = async (...args: readonly string[]) =>
    (await runSubprocessOrThrow("git", args, { cwd: root(), env: environment() })).trim()
  const intake = (...args: readonly string[]) =>
    runSubprocess(process.execPath, [ENTRY, ...args], { cwd: root(), env: environment() })
  const openTasks = (...ids: readonly string[]) =>
    writeFileSync(join(bin(), "status"), ids.map((id) => `${id}\ttodo\n`).join(""))
  const pullRequests = (...list: readonly object[]) =>
    writeFileSync(join(bin(), "prs.json"), JSON.stringify(list))
  const push = (branch: string) => git("update-ref", `refs/remotes/origin/${branch}`, "HEAD")
  const chain = (branch: string, ...ids: readonly string[]) => ({
    branch,
    tasks: ids.map((id) => ({ id, summary: `${id} の題` })),
  })
  /** 件名と `Night-Status` だけを持つ、ファイルを足すコミット。 */
  const nightCommit = (id: string) =>
    commitFile(`${id}.txt`, `${id}\n`, `${id}: 題`, "Night-Status: done")
  const stopCommit = (id: string) =>
    git("commit", "--quiet", "--allow-empty", "-m", `${id}: 停止`, "-m", "Night-Status: stopped")

  async function commitFile(path: string, content: string, ...messages: readonly string[]) {
    writeFileSync(join(root(), path), content)
    await git("add", ".")
    await git("commit", "--quiet", ...messages.flatMap((message) => ["-m", message]))
    return git("rev-parse", "HEAD")
  }

  /** 引き渡しのブランチを、リモート追跡の参照として置く。 */
  async function handOff(date: string, plan: unknown): Promise<void> {
    await git("switch", "--quiet", "--orphan", "handoff")
    await commitFile("plan.json", JSON.stringify(plan), "引き渡し")
    await git("update-ref", `refs/remotes/origin/night/${date}`, "HEAD")
    await git("switch", "--quiet", "main")
    await git("branch", "--quiet", "-D", "handoff")
  }

  beforeEach(async () => {
    mkdirSync(root())
    mkdirSync(bin())
    writeFileSync(join(bin(), "gh"), FAKE_GH, { mode: 0o755 })
    writeFileSync(join(bin(), "tw"), FAKE_TW, { mode: 0o755 })
    openTasks()
    pullRequests()
    await git("init", "--quiet", "--initial-branch=main")
  })

  test("番号のいちばん大きいブランチを読み、停止は -stopped からも読む", async () => {
    const base = await commitFile("shared.txt", "base\n", "base")
    for (const suffix of ["", "-2", "-9", "-10"]) {
      await git("switch", "--quiet", "--create", `a${suffix}`, base)
      await nightCommit("T-1")
      await push(`${CHAIN_A}${suffix}`)
    }
    const latest = await git("rev-parse", "HEAD")
    await stopCommit("T-1")
    await stopCommit("T-2")
    const stopped = await git("rev-parse", "HEAD")
    await push(`${CHAIN_A}-stopped`)
    await git("switch", "--quiet", "--create", "b", base)
    await stopCommit("T-3")
    const only = await git("rev-parse", "HEAD")
    await push(`${CHAIN_B}-stopped`)
    await git("switch", "--quiet", "main")
    await handOff("2026-01-02", {
      date: "2026-01-02",
      base,
      chains: [chain(CHAIN_A, "T-1", "T-2"), chain(CHAIN_B, "T-3")],
    })

    const { stdout } = await intake()

    expect(stdout.trimEnd().split("\n")).toEqual([
      `TAKE\tT-1\t${CHAIN_A}-10\t${latest}\t-\tT-1 の題`,
      `STOPPED\tT-2\t${CHAIN_A}-10\t${stopped}`,
      `STOPPED\tT-3\t${CHAIN_B}-stopped\t${only}`,
    ])
  })

  test("origin/main に取り込まれたタスクは、取り込まれた順の CLOSE と LANDED に分かれる", async () => {
    const base = await commitFile("shared.txt", "base\n", "base")
    await git("switch", "--quiet", "--create", "upstream")
    await commitFile("night-time.txt", "x\n", "夜のあいだの変更")
    await git("switch", "--quiet", "--create", "a")
    await nightCommit("T-1")
    await nightCommit("T-2")
    await nightCommit("T-3")
    await push(CHAIN_A)
    await git("switch", "--quiet", "upstream")
    // Rebase and merge の代わり。ハッシュの違うコミットを同じ件名で積む。
    for (const id of ["T-2", "T-1", "T-3"]) {
      await commitFile(`landed-${id}.txt`, "x\n", `${id}: 題`)
    }
    await push("main")
    await git("switch", "--quiet", "main")
    await handOff("2026-01-02", {
      date: "2026-01-02",
      base,
      chains: [chain(CHAIN_A, "T-1", "T-2", "T-3")],
    })
    openTasks("T-1", "T-2")

    const { stdout } = await intake()

    expect(stdout.trimEnd().split("\n")).toEqual([
      `CLOSE\tT-2\t${CHAIN_A}`,
      `CLOSE\tT-1\t${CHAIN_A}`,
      `LANDED\tT-3\t${CHAIN_A}`,
    ])
  })

  test("PR が下書きか承認待ちのチェーンは TAKE に出さず、gh が失敗したら問題の行を足す", async () => {
    const base = await commitFile("shared.txt", "base\n", "base")
    await git("switch", "--quiet", "--create", "a")
    await nightCommit("T-1")
    await push(`${CHAIN_A}-2`)
    await git("switch", "--quiet", "--create", "b", base)
    const second = await nightCommit("T-2")
    await push(CHAIN_B)
    await git("switch", "--quiet", "main")
    await handOff("2026-01-02", {
      date: "2026-01-02",
      base,
      chains: [chain(CHAIN_A, "T-1"), chain(CHAIN_B, "T-2")],
    })
    pullRequests(
      { number: 12, state: "OPEN", isDraft: false, headRefName: `${CHAIN_A}-2` },
      { number: 11, state: "OPEN", isDraft: true, headRefName: CHAIN_A },
      { number: 10, state: "CLOSED", isDraft: false, headRefName: CHAIN_B },
      { number: 9, state: "MERGED", isDraft: false, headRefName: "other" },
    )

    const listed = await intake()

    expect(listed.stdout.trimEnd().split("\n")).toEqual([
      `TAKE\tT-2\t${CHAIN_B}\t${second}\t-\tT-2 の題`,
      `PR\t${CHAIN_A}\t11\t下書き`,
      `PR\t${CHAIN_A}-2\t12\t承認待ち`,
      `PR\t${CHAIN_B}\t10\t閉じた`,
    ])

    rmSync(join(bin(), "prs.json"))
    const failed = await intake()

    expect(failed.exitCode).toBe(0)
    expect(failed.stdout.trimEnd().split("\n")).toEqual([
      expect.stringMatching(/^TAKE\tT-1\t/),
      expect.stringMatching(/^TAKE\tT-2\t/),
      "PROBLEM\t-\tgh pr list が失敗し、PR の状態を読めない",
    ])
  })

  test("コンフリクトの無いチェーンから順に、コンフリクトするファイルを名指して並べる", async () => {
    const base = await commitFile("shared.txt", "base\n", "base")
    const plan = {
      date: "2026-01-02",
      base,
      chains: [
        {
          branch: CHAIN_A,
          tasks: [
            { id: "T-1", summary: "一つ目" },
            { id: "T-2", summary: "二つ目" },
          ],
        },
        { branch: CHAIN_B, tasks: [{ id: "T-3", summary: "三つ目" }] },
      ],
    }
    await git("switch", "--quiet", "--create", "a")
    const first = await commitFile("a.txt", "a\n", "T-1: 一つ目", "Night-Status: done")
    const second = await commitFile("shared.txt", "night\n", "T-2: 二つ目", "Night-Status: done")
    await git("update-ref", `refs/remotes/origin/${CHAIN_A}`, "HEAD")
    await git("switch", "--quiet", "--create", "b", base)
    const third = await commitFile("b.txt", "b\n", "T-3: 三つ目", "Night-Status: done")
    await git("update-ref", `refs/remotes/origin/${CHAIN_B}`, "HEAD")
    await git("switch", "--quiet", "main")
    await commitFile("shared.txt", "main\n", "別の変更")
    await handOff("2026-01-01", { ...plan, chains: [] })
    await handOff("2026-01-02", plan)

    const result = await intake()

    expect(result.stdout.trimEnd().split("\n")).toEqual([
      `TAKE\tT-3\t${CHAIN_B}\t${third}\t-\t三つ目`,
      `TAKE\tT-1\t${CHAIN_A}\t${first}\t-\t一つ目`,
      `TAKE\tT-2\t${CHAIN_A}\t${second}\tshared.txt\t二つ目`,
    ])
  })

  test("同じチェーンの前のコミットに積んだ変更は、コンフリクトと見なさない", async () => {
    const base = await commitFile("shared.txt", "base\n", "base")
    await git("switch", "--quiet", "--create", "a")
    await commitFile("shared.txt", "one\n", "T-1: 一つ目", "Night-Status: done")
    await commitFile("shared.txt", "two\n", "T-2: 二つ目", "Night-Status: done")
    await git("update-ref", `refs/remotes/origin/${CHAIN_A}`, "HEAD")
    await git("switch", "--quiet", "main")
    await handOff("2026-01-02", {
      date: "2026-01-02",
      base,
      chains: [
        {
          branch: CHAIN_A,
          tasks: [
            { id: "T-1", summary: "一つ目" },
            { id: "T-2", summary: "二つ目" },
          ],
        },
      ],
    })

    const { stdout } = await intake()

    expect(stdout.trimEnd().split("\n")).toEqual([
      expect.stringMatching(/^TAKE\tT-1\t.*\t-\t一つ目$/),
      expect.stringMatching(/^TAKE\tT-2\t.*\t-\t二つ目$/),
    ])
  })

  test("停止・取り込み済み・計画と違う点は、理由の分かる行で出る", async () => {
    const old = await commitFile("shared.txt", "old\n", "old")
    const base = await commitFile("shared.txt", "base\n", "base")
    await git("switch", "--quiet", "--create", "a", old)
    await commitFile("a.txt", "a\n", "T-1: 一つ目", "Night-Status: done")
    await git(
      "commit",
      "--quiet",
      "--allow-empty",
      "-m",
      "T-2: 停止",
      "-m",
      "Night-Status: stopped",
    )
    const stopped = await git("rev-parse", "HEAD")
    const missing = await commitFile("a.txt", "b\n", "T-3: 三つ目")
    await git("update-ref", `refs/remotes/origin/${CHAIN_A}`, "HEAD")
    await git("switch", "--quiet", "main")
    await commitFile("a.txt", "a\n", "T-1: 一つ目")
    await handOff("2026-01-02", {
      date: "2026-01-02",
      base,
      chains: [
        {
          branch: CHAIN_A,
          tasks: ["T-1", "T-2", "T-3"].map((id) => ({ id, summary: `${id} の題` })),
        },
        { branch: CHAIN_B, tasks: [{ id: "T-4", summary: "四つ目" }] },
      ],
    })

    const { stdout } = await intake("--date", "2026-01-02")

    expect(stdout.trimEnd().split("\n")).toEqual([
      `STOPPED\tT-2\t${CHAIN_A}\t${stopped}`,
      `LANDED\tT-1\t${CHAIN_A}`,
      `PROBLEM\t${CHAIN_A}\t計画の基点から分岐していない`,
      `PROBLEM\t${CHAIN_A}\tNight-Status が done でも stopped でもないコミット ${missing}「T-3: 三つ目」`,
      `PROBLEM\t${CHAIN_B}\tpush されていない（T-4）`,
    ])
  })
})
