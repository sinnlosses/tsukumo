// hook の拒否の記録と集計の契約を、スクリプトを実際に起こして確かめる。
// 記録は一時の git リポジトリの共有の git dir に置かれる。

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import process from "node:process"

import { beforeEach, describe, expect, test } from "vitest"

import { BASH_GUARD_HOOKS } from "../../../../scripts/hook/lib/bash-denial.ts"
import { runSubprocess } from "../../../fixture/subprocess.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const tempDir = useTempDir("hook-denial")
let repoDir = ""

beforeEach(async () => {
  repoDir = tempDir()
  await runSubprocess("git", ["init", "--quiet"], { cwd: repoDir })
})

describe("拒否の記録", () => {
  test.each([
    ["deny-broad-kill", "pkill-killall", { command: "pkill -f vitest" }],
    ["deny-sed-in-place", "sed-in-place", { command: "sed -i s/a/b/ notes.txt" }],
  ])("%s が拒むと、時刻・hook・規則のキー・actor だけの1行が増える", async (hook, rule, call) => {
    const result = await runBashHook(call)
    expect(result.exitCode).toBe(2)

    const [line, ...rest] = readDenialLines()
    expect(rest).toEqual([])
    expect(Object.keys(JSON.parse(line ?? "")).toSorted()).toEqual(["actor", "at", "hook", "rule"])
    expect(JSON.parse(line ?? "")).toMatchObject({
      hook,
      rule,
      actor: "agent" in call ? "subagent" : "main",
    })
  })

  test("拒まない呼び出しでは増えない", async () => {
    expect((await runBashHook({ command: "kill 123" })).exitCode).toBe(0)
    expect((await runBashHook({ command: "sed -n 1p notes.txt" })).exitCode).toBe(0)
    expect(readDenialLines()).toEqual([])
  })

  test("保存先に書けなくても、終了コードと stderr は書けるときと同じ", async () => {
    const call = { command: "pkill -f vitest" }
    const writable = await runBashHook(call)
    rmSync(join(repoDir, ".git", "hook-denials"), { recursive: true })
    writeFileSync(join(repoDir, ".git", "hook-denials"), "")
    const unwritable = await runBashHook(call)
    expect(unwritable.exitCode).toBe(writable.exitCode)
    expect(unwritable.stderr).toBe(writable.stderr)
  })
})

describe("log-only の hook", () => {
  test("拒まずに通し、log-only の行だけを記録に残す", async () => {
    const result = await runBashHook(
      { command: "pkill -f vitest" },
      { TSUKUMO_HOOK_LOG_ONLY: "deny-broad-kill" },
    )
    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe("")

    const [line, ...rest] = readDenialLines()
    expect(rest).toEqual([])
    expect(JSON.parse(line ?? "")).toMatchObject({
      hook: "deny-broad-kill",
      rule: "pkill-killall",
      mode: "log-only",
    })
  })

  test("log-only でない hook は、同じ入力でも拒む", async () => {
    const result = await runBashHook(
      { command: "pkill -f vitest" },
      { TSUKUMO_HOOK_LOG_ONLY: "deny-sed-in-place" },
    )
    expect(result.exitCode).toBe(2)
  })

  test.each([
    ["書き先が変数のリダイレクト", 'echo x > "$OUT"', "redirect-write-unresolved"],
    ["Python のコードでの書き込み", `python3 -c "open(path,'w')"`, "python-write"],
  ])(
    "deny-sed-in-place の %s は、拒まずに規則のキーを log-only で記録する",
    async (_name, command, rule) => {
      const result = await runBashHook({ command })
      expect(result.exitCode).toBe(0)
      expect(result.stderr).toBe("")
      expect(JSON.parse(readDenialLines()[0] ?? "")).toMatchObject({
        hook: "deny-sed-in-place",
        rule,
        mode: "log-only",
      })
    },
  )

  test("deny-sed-in-place でも、作業ツリーの中と確定した書き込みは拒む", async () => {
    const result = await runBashHook({ command: "sed -i s/a/b/ notes.txt" })
    expect(result.exitCode).toBe(2)
    expect(JSON.parse(readDenialLines()[0] ?? "")).not.toHaveProperty("mode")
  })

  test("再生で拒むはずだった形が一覧に出て、集計の拒否の回数には数えない", async () => {
    writeRegistration()
    const env = { TSUKUMO_HOOK_LOG_ONLY: "deny-broad-kill" }
    await runBashHook({ command: "pkill -f vitest" }, env)
    await runBashHook({ command: "killall node", agent: true }, env)

    const replay = await runHook(["scripts/hook/hook-denial-replay.ts"], "")
    expect(replay.exitCode).toBe(0)
    const [heading, entry, ...rest] = replay.stdout.split("\n")
    expect(heading).toBe("直近 7 日に、log-only で拒むはずだった形")
    expect(entry).toMatch(/^deny-broad-kill pkill-killall: 2（main 1 \/ subagent 1）/)
    expect(rest).toEqual([""])

    const tally = await runHook(["scripts/hook/hook-denial-tally.ts"], "")
    expect(tallyLines(tally.stdout)).toEqual(expectedTally({}))
  })

  test("log-only の記録が無ければ、無いと出す", async () => {
    const replay = await runHook(["scripts/hook/hook-denial-replay.ts"], "")
    expect(replay.stdout).toBe("直近 7 日に、log-only で拒むはずだった形はない\n")
  })
})

describe("集計", () => {
  test("登録された hook を、0件のものも含めて全部並べる", async () => {
    writeRegistration()
    await runBashHook({ command: "pkill -f vitest" })

    const result = await runHook(["scripts/hook/hook-denial-tally.ts"], "")
    expect(result.exitCode).toBe(0)
    expect(tallyLines(result.stdout)).toEqual(
      expectedTally({
        "deny-broad-kill": [
          "deny-broad-kill: 1",
          "  pkill-killall: 1（main 1 / subagent 0 / 不明 0）",
        ],
      }),
    )
  })

  test("単独の deny-* の入口で登録されていても、その名前を並べる", async () => {
    writeRegistration(['node "$CLAUDE_PROJECT_DIR/scripts/hook/deny-broad-kill.ts"'])

    const result = await runHook(["scripts/hook/hook-denial-tally.ts"], "")
    expect(tallyLines(result.stdout)).toEqual(["deny-broad-kill: 0"])
  })

  test("規則のキーごとに main / subagent / 不明の件数を出し、actor の欄が無い旧い行は不明に数える", async () => {
    writeRegistration()
    const at = Temporal.Now.instant().toString()
    writeDenialLines(at.slice(0, 7), [
      { at, hook: "deny-broad-kill", rule: "pkill-killall", actor: "main" },
      { at, hook: "deny-broad-kill", rule: "pkill-killall", actor: "subagent" },
      { at, hook: "deny-broad-kill", rule: "pkill-killall", actor: "subagent" },
      { at, hook: "deny-broad-kill", rule: "pkill-killall" },
    ])
    const result = await runHook(["scripts/hook/hook-denial-tally.ts"], "")
    expect(tallyLines(result.stdout)).toEqual(
      expectedTally({
        "deny-broad-kill": [
          "deny-broad-kill: 4",
          "  pkill-killall: 4（main 1 / subagent 2 / 不明 1）",
        ],
      }),
    )
  })

  test("登録に無い hook の名前（tw の関門）も、未登録と付けて内訳つきで出す", async () => {
    writeRegistration()
    const at = Temporal.Now.instant().toString()
    writeDenialLines(at.slice(0, 7), [
      { at, hook: "tw-commit-guard", rule: "shell-write", actor: "subagent" },
    ])
    const result = await runHook(["scripts/hook/hook-denial-tally.ts"], "")
    expect(tallyLines(result.stdout)).toEqual([
      ...expectedTally({}),
      "tw-commit-guard（未登録）: 1",
      "  shell-write: 1（main 0 / subagent 1 / 不明 0）",
    ])
  })

  test("記録が無ければ全部0で出す", async () => {
    writeRegistration()
    const result = await runHook(["scripts/hook/hook-denial-tally.ts"], "")
    expect(tallyLines(result.stdout)).toEqual(expectedTally({}))
  })

  test("deny-web-fetch-host は log-only の行も、ホストごとに件数の多い順で出す", async () => {
    writeRegistration()
    const at = Temporal.Now.instant().toString()
    const row = (host: string) => ({
      at,
      hook: "deny-web-fetch-host",
      rule: "host-outside-allowlist",
      actor: "subagent",
      mode: "log-only",
      host,
    })
    writeDenialLines(at.slice(0, 7), [row("b.test"), row("a.test"), row("a.test")])
    const result = await runHook(["scripts/hook/hook-denial-tally.ts"], "")
    expect(result.stdout.split("\n").slice(-4)).toEqual([
      "deny-web-fetch-host のホストごとの件数（log-only を含む）",
      "  a.test: 2",
      "  b.test: 1",
      "",
    ])
  })

  test("期間の外の記録は数えない", async () => {
    writeRegistration()
    writeDenialLines("2020-01", [
      { at: "2020-01-01T00:00:00Z", hook: "deny-broad-kill", rule: "pkill-killall", actor: "main" },
    ])
    const result = await runHook(["scripts/hook/hook-denial-tally.ts", "--days", "7"], "")
    expect(tallyLines(result.stdout)).toEqual(expectedTally({}))
  })
})

function tallyLines(stdout: string): readonly string[] {
  const lines = stdout.split("\n").slice(1, -1)
  const hostSection = lines.findIndex((line) => line.startsWith("deny-web-fetch-host のホスト"))
  return hostSection === -1 ? lines : lines.slice(0, hostSection)
}

function expectedTally(own: Readonly<Record<string, readonly string[]>>): readonly string[] {
  return BASH_GUARD_HOOKS.flatMap((hook) => own[hook] ?? [`${hook}: 0`])
}

const BASH_GUARD_COMMAND = 'node "$CLAUDE_PROJECT_DIR/scripts/hook/bash-guard.ts"'

function writeRegistration(commands: readonly string[] = [BASH_GUARD_COMMAND]): void {
  mkdirSync(join(repoDir, ".claude"))
  writeFileSync(
    join(repoDir, ".claude", "settings.json"),
    JSON.stringify({
      hooks: { PreToolUse: [{ hooks: commands.map((command) => ({ command })) }] },
    }),
  )
}

function writeDenialLines(month: string, lines: readonly object[]): void {
  const directory = join(repoDir, ".git", "hook-denials")
  mkdirSync(directory)
  writeFileSync(
    join(directory, `${month}.jsonl`),
    lines.map((line) => `${JSON.stringify(line)}\n`).join(""),
  )
}

type Call = {
  readonly command: string
  readonly agent?: boolean
  readonly background?: boolean
}

function runBashHook(call: Call, extraEnv: Record<string, string> = {}) {
  const input = JSON.stringify({
    tool_name: "Bash",
    tool_input: { command: call.command, run_in_background: call.background === true },
    cwd: repoDir,
    ...(call.agent === true ? { agent_id: "subagent-1" } : {}),
  })
  return runHook(["scripts/hook/bash-guard.ts"], input, extraEnv)
}

function runHook(args: readonly string[], input: string, extraEnv: Record<string, string> = {}) {
  const [script = "", ...rest] = args
  return runSubprocess(process.execPath, [resolve(script), ...rest], {
    cwd: repoDir,
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: repoDir,
      TSUKUMO_HOOK_DENIAL_RECORD: "on",
      ...extraEnv,
    },
    input,
  })
}

function readDenialLines(): readonly string[] {
  const directory = join(repoDir, ".git", "hook-denials")
  try {
    return readdirSync(directory).flatMap((name) =>
      readFileSync(join(directory, name), "utf8")
        .split("\n")
        .filter((line) => line !== ""),
    )
  } catch {
    return []
  }
}
