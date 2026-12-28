// 書き出しが作業ツリー・index・リモートを変えず、着手も登録しないことを、使い捨てリポジトリと偽の `tw` で入口を起こして確かめる。

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

import { beforeEach, describe, expect, test } from "vitest"

import { runSubprocess, runSubprocessOrThrow } from "../../fixture/subprocess.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const ENTRY = fileURLToPath(new URL("../../../scripts/dev/night-handoff.ts", import.meta.url))
const DATE = "2026-01-02"
const BRANCH = `night/${DATE}`
const GIT_LOAD_TIMEOUT_MS = 20_000

/** 呼ばれた引数を記録し、`status` と `show` にだけ答える。 */
const FAKE_TW = `#!/bin/sh
here=$(dirname "$0")
echo "$*" >> "$here/calls"
case "$1" in
  status) cat "$here/status" ;;
  show) cat "$here/$2.md" ;;
  *) exit 1 ;;
esac
`

describe("night-handoff", { timeout: GIT_LOAD_TIMEOUT_MS }, () => {
  const tempDir = useTempDir("night-handoff")
  const root = () => join(tempDir(), "repo")
  const remote = () => join(tempDir(), "remote.git")
  const bin = () => join(tempDir(), "bin")
  const environment = () => ({
    ...process.env,
    PATH: `${bin()}:${process.env["PATH"] ?? ""}`,
    GIT_AUTHOR_NAME: "test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "test",
    GIT_COMMITTER_EMAIL: "test@example.com",
  })

  const git = (...args: readonly string[]) =>
    runSubprocessOrThrow("git", args, { cwd: root(), env: environment() })
  const handOff = (...args: readonly string[]) =>
    runSubprocess(process.execPath, [ENTRY, "--date", DATE, ...args], {
      cwd: root(),
      env: environment(),
    })

  function writeTask(id: string, path: string, note = ""): void {
    writeFileSync(join(bin(), `${id}.md`), `# ${id}\n${note}\n### 名指すファイル\n- \`${path}\`\n`)
  }

  beforeEach(async () => {
    mkdirSync(root())
    mkdirSync(bin())
    writeFileSync(join(bin(), "tw"), FAKE_TW, { mode: 0o755 })
    writeFileSync(
      join(bin(), "status"),
      ["T-1", "T-2", "T-3"]
        .map((id) => [id, "todo", "sonnet", "Y", "-", "READY", "-", `${id} の題`, "-", "-"])
        .map((columns) => `${columns.join("\t")}\n`)
        .join(""),
    )
    writeTask("T-1", "src/a.ts", `- ${homedir()}/secret-place を読む`)
    writeTask("T-2", "src/b.ts")
    writeTask("T-3", "src/a.ts")

    await runSubprocessOrThrow("git", ["init", "--quiet", "--bare", remote()])
    await git("init", "--quiet", "--initial-branch=main")
    writeFileSync(join(root(), "README.md"), "readme\n")
    await git("add", ".")
    await git("commit", "--quiet", "-m", "base")
    await git("remote", "add", "origin", remote())
    writeFileSync(join(root(), "README.md"), "staged\n")
    await git("add", ".")
    writeFileSync(join(root(), "README.md"), "unstaged\n")
  })

  test("--write が無ければ、並びだけを出してブランチを作らない", async () => {
    const result = await handOff()

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(`CHAIN\tclaude/night-${DATE}-a\tT-3\tT-3 の題`)
    expect(await git("branch", "--list", BRANCH)).toBe("")
  })

  test("--write は、親の無いコミット1つに並びと全文を入れ、作業ツリーと index を変えない", async () => {
    const before = await git("status", "--porcelain")

    const result = await handOff("--write")

    expect(result.exitCode).toBe(0)
    expect(await git("status", "--porcelain")).toBe(before)
    expect((await git("rev-list", "--parents", BRANCH)).trim().split(/\s+/)).toHaveLength(1)
    expect(JSON.parse(await git("show", `${BRANCH}:plan.json`))).toEqual({
      date: DATE,
      base: (await git("rev-parse", "main")).trim(),
      chains: [
        {
          branch: `claude/night-${DATE}-a`,
          tasks: [
            { id: "T-1", summary: "T-1 の題" },
            { id: "T-3", summary: "T-3 の題" },
          ],
        },
        { branch: `claude/night-${DATE}-b`, tasks: [{ id: "T-2", summary: "T-2 の題" }] },
      ],
    })
    expect(await git("show", `${BRANCH}:T-1.md`)).toContain("- ~/secret-place を読む")
    expect(await git("grep", "--fixed-strings", "-c", "# T-", BRANCH)).toContain("T-2.md")
  })

  test("着手の登録と push は行わず、打つコマンドを出力する", async () => {
    const result = await handOff("--write")

    expect(result.stdout).toContain("tw claim T-1\n  tw claim T-3\n  tw claim T-2\n")
    expect(result.stdout).toContain(`git push origin main ${BRANCH}`)
    expect(result.stdout).toContain("公開される")
    expect(readFileSync(join(bin(), "calls"), "utf8").split("\n")).not.toContainEqual(
      expect.stringMatching(/^claim/),
    )
    expect(await git("ls-remote", "origin")).toBe("")
  })

  test("ほかのタスクを待つタスクは、待つ相手を並びに書き、着手のコマンドを出さない", async () => {
    writeFileSync(
      join(bin(), "status"),
      [
        ["T-2", "READY"],
        ["T-1", "BLOCKED:T-2"],
      ]
        .map(([id, readiness]) =>
          [id, "todo", "sonnet", "Y", "-", readiness, "-", `${id} の題`, "-", "-"].join("\t"),
        )
        .join("\n"),
    )

    const result = await handOff("--write")

    expect(JSON.parse(await git("show", `${BRANCH}:plan.json`))).toMatchObject({
      chains: [
        {
          tasks: [
            { id: "T-2", summary: "T-2 の題" },
            { id: "T-1", summary: "T-1 の題", waitsFor: ["T-2"] },
          ],
        },
      ],
    })
    expect(result.stdout).toContain("tw claim T-2\n")
    expect(result.stdout).not.toContain("tw claim T-1")
    expect(result.stdout).toContain("ほかのタスクを待つ T-1 は")
  })

  test("同じ日付のブランチに違う中身があれば、--force を付けるまで書き換えない", async () => {
    await handOff("--write")
    const first = await git("rev-parse", BRANCH)

    const same = await handOff("--write")
    expect(same.exitCode).toBe(0)
    expect(await git("rev-parse", BRANCH)).toBe(first)

    const refused = await handOff("--write", "--exclude", "T-1")
    expect(refused.exitCode).toBe(1)
    expect(await git("rev-parse", BRANCH)).toBe(first)

    const forced = await handOff("--write", "--force", "--exclude", "T-1")
    expect(forced.exitCode).toBe(0)
    expect(await git("ls-tree", "--name-only", BRANCH)).toBe("T-2.md\nT-3.md\nplan.json\n")
  })
})
