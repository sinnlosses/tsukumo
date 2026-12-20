// 作業ツリーの様子の読み方と字の組み方、読めないときの畳み方を検証する。

import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, test } from "vitest"

import { readWorktreeStates } from "../../../scripts/hub/worktree-state-read.ts"
import {
  countPorcelainLines,
  formatWorktreeState,
  parseAheadBehind,
  parseClaimedTasks,
  parseDefaultBranch,
} from "../../../scripts/hub/worktree-state.ts"
import { runSubprocessOrThrow } from "../../fixture/subprocess.ts"

describe("formatWorktreeState", () => {
  test("差・未コミット・着手中のタスクを・で区切って並べる", () => {
    expect(formatWorktreeState({ ahead: 3, behind: 1, uncommitted: 5, tasks: ["架空の甲"] })).toBe(
      "↑3 ↓1・未コミット 5・架空の甲",
    )
  })

  test("差が無い・未コミットが無い・着手が無い項は出さない", () => {
    expect(formatWorktreeState({ ahead: 0, behind: 4, uncommitted: 0, tasks: [] })).toBe("↓4")
    expect(formatWorktreeState({ ahead: 2, behind: 0, uncommitted: 0, tasks: [] })).toBe("↑2")
    expect(formatWorktreeState({ ahead: 0, behind: 0, uncommitted: 1, tasks: [] })).toBe(
      "未コミット 1",
    )
    expect(formatWorktreeState({ ahead: 0, behind: 0, uncommitted: 0, tasks: ["架空の乙"] })).toBe(
      "架空の乙",
    )
  })

  test("何も無ければ空", () => {
    expect(formatWorktreeState({ ahead: 0, behind: 0, uncommitted: 0, tasks: [] })).toBe("")
  })
})

describe("出力の読み方", () => {
  test("rev-list の件数を ahead・behind に読む", () => {
    expect(parseAheadBehind("3\t1\n")).toEqual({ ahead: 3, behind: 1 })
    expect(parseAheadBehind("読めない")).toBeUndefined()
  })

  test("status の行数を数え、空行は数えない", () => {
    expect(countPorcelainLines(" M a.ts\n?? b.ts\n")).toBe(2)
    expect(countPorcelainLines("")).toBe(0)
  })

  test("origin/HEAD の指す先を読み、空なら無い", () => {
    expect(parseDefaultBranch("origin/main\n")).toBe("origin/main")
    expect(parseDefaultBranch("\n")).toBeUndefined()
  })

  test("tw status --claims のタスク ID を読み、形が違えば読めない", () => {
    expect(
      parseClaimedTasks(
        `{"claims": [{"task": "架空の乙", "stage": null}, {"task": "架空の丙", "stage": "x"}]}`,
      ),
    ).toEqual(["架空の乙", "架空の丙"])
    expect(parseClaimedTasks(`{"claims": []}`)).toEqual([])
    expect(parseClaimedTasks("MISSING")).toBeUndefined()
  })
})

describe("readWorktreeStates", () => {
  test("コマンドが失敗した作業ツリーは unreadable を返し、例外にしない", async () => {
    await expect(readWorktreeStates(["/架空/無い作業ツリー"])).resolves.toEqual([
      { path: "/架空/無い作業ツリー", kind: "unreadable" },
    ])
  })

  test("tw を使っていない git リポジトリでも、git が読めれば様子が出る", async () => {
    const dir = await mkdtemp(join(tmpdir(), "worktree-state-"))
    try {
      const git = (...args: string[]): Promise<string> =>
        runSubprocessOrThrow("git", [
          "-C",
          dir,
          "-c",
          "user.name=t",
          "-c",
          "user.email=t@example.invalid",
          ...args,
        ])
      await git("init", "-q", "-b", "main")
      await git("commit", "-q", "--allow-empty", "-m", "架空")
      await writeFile(join(dir, "a.txt"), "x")
      const [reading] = await readWorktreeStates([dir])
      expect(reading).toMatchObject({ kind: "ok" })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
