// 委譲先が `tw verify` をバックグラウンドで打つ形を、止めずに記録だけ残す hook（log-only）の契約を、
// スクリプトを実際に起こして確かめる。記録は一時の git リポジトリの共有の git dir に置かれる。
// コマンドの形の表は runsTwVerify のテストが持ち、ここは委譲先とバックグラウンドの組み合わせを見る。
//
// 入力の形（`agent_id`・`tool_input.run_in_background`）は、この hook を実機で起こして
// 記録した形に合わせている。

import { readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import process from "node:process"

import { beforeEach, describe, expect, test } from "vitest"

import { runSubprocess } from "../../fixture/subprocess.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"

const HOOK_PATH = resolve("scripts/hook/bash-guard.ts")
const SUBAGENT_ID = "subagent-1"

const tempDir = useTempDir("background-verify-guard")
let repoDir = ""

beforeEach(async () => {
  repoDir = tempDir()
  await runSubprocess("git", ["init", "--quiet"], { cwd: repoDir })
})

describe("委譲先のバックグラウンドの tw verify を記録だけする hook", () => {
  test("委譲先のバックグラウンドの tw verify は止めず、規則のキーを log-only で記録する", async () => {
    const result = await runHook("tw verify", { fromSubagent: true, runInBackground: true })
    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe("")
    const [line, ...rest] = readDenialLines()
    expect(rest).toEqual([])
    expect(JSON.parse(line ?? "")).toMatchObject({
      hook: "deny-background-verify",
      rule: "background-verify",
      actor: "subagent",
      mode: "log-only",
    })
  })

  test("委譲先の前景の tw verify は記録しない", async () => {
    const result = await runHook("tw verify", { fromSubagent: true, runInBackground: false })
    expect(result.exitCode).toBe(0)
    expect(readDenialLines()).toEqual([])
  })

  test("メインのバックグラウンドの tw verify は記録しない", async () => {
    const result = await runHook("tw verify", { fromSubagent: false, runInBackground: true })
    expect(result.exitCode).toBe(0)
    expect(readDenialLines()).toEqual([])
  })
})

function runHook(
  command: string,
  options: { readonly fromSubagent: boolean; readonly runInBackground: boolean },
) {
  const input = JSON.stringify({
    tool_name: "Bash",
    tool_input: { command, run_in_background: options.runInBackground },
    cwd: repoDir,
    ...(options.fromSubagent ? { agent_id: SUBAGENT_ID, agent_type: "implementer" } : {}),
  })
  return runSubprocess(process.execPath, [HOOK_PATH], {
    cwd: repoDir,
    env: { ...process.env, CLAUDE_PROJECT_DIR: repoDir, TSUKUMO_HOOK_DENIAL_RECORD: "on" },
    input,
  })
}

function readDenialLines(): string[] {
  const dir = join(repoDir, ".git", "hook-denials")
  let files: string[] = []
  try {
    files = readdirSync(dir)
  } catch {
    return []
  }
  return files.flatMap((file) =>
    readFileSync(join(dir, file), "utf8")
      .split("\n")
      .filter((line) => line !== ""),
  )
}
