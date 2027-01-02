import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { beforeEach, describe, expect, it } from "vitest"

import { readWorktreeStates } from "../../../../src/server/worktree/adapter/worktree-state-read.ts"
import { createClaimedTaskMemory } from "../../../../src/server/worktree/core/claimed-task-memory.ts"
import { git, initGitRepository } from "../../../fixture/git-repository.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const tempDir = useTempDir("worktree-state-read")

let main = ""

beforeEach(async () => {
  main = join(tempDir(), "本体")
  await initGitRepository(main)
  await git(main, "commit", "--quiet", "--allow-empty", "-m", "架空の頭")
})

/** `tw` の代わりに `line` を印字して `exitCode` で終わるスクリプトを置き、そのパスを返す。 */
function fakeTw(line: string, exitCode = 0): string {
  const path = join(tempDir(), "tw")
  writeFileSync(path, `#!/bin/sh\necho '${line}'\nexit ${String(exitCode)}\n`, { mode: 0o755 })
  return path
}

/** 呼ばれた回数を記録して、着手中のタスクを1件返す `tw` を置く。 */
function countingTw(): { readonly tw: string; readonly count: () => number } {
  const path = join(tempDir(), "tw")
  const log = join(tempDir(), "tw.log")
  writeFileSync(log, "")
  writeFileSync(
    path,
    `#!/bin/sh\necho x >> '${log}'\necho '{"claims":[{"task":"架空のタスク","stage":null}]}'\n`,
    { mode: 0o755 },
  )
  return { tw: path, count: () => readFileSync(log, "utf8").split("\n").length - 1 }
}

const tools = (tw: string) => ({ tw, env: { PATH: "/usr/bin:/bin" } })

/** `.beads` の無いプロジェクトの覚え（毎回読む）。 */
const noMemory = createClaimedTaskMemory({
  createStampReader: () => () => Promise.resolve({ kind: "missing" }),
  now: () => 0,
})

describe("readWorktreeStates", () => {
  it("既定のブランチとの差・未コミットの件数・着手中のタスクを字にする", async () => {
    await git(main, "switch", "--quiet", "-c", "架空の枝")
    await git(main, "commit", "--quiet", "--allow-empty", "-m", "架空の作業")
    writeFileSync(join(main, "a.txt"), "架空")
    const tw = fakeTw(`{"claims":[{"task":"架空のタスク","stage":null}]}`)

    expect(await readWorktreeStates([main], tools(tw), noMemory)).toEqual([
      { kind: "read", path: main, text: "↑1・未コミット 1・架空のタスク" },
    ])
  })

  it.each([
    { name: "tw が無い", tw: () => join(tempDir(), "無い-tw") },
    { name: "tw がそのリポジトリを知らない", tw: () => fakeTw("MISSING", 6) },
    { name: "tw の出力の形が違う", tw: () => fakeTw("架空の出力") },
  ])("$name ときは、着手が無いのと同じに読む", async (scene) => {
    expect(await readWorktreeStates([main], tools(scene.tw()), noMemory)).toEqual([
      { kind: "read", path: main, text: "" },
    ])
  })

  it("git が失敗した作業ツリーだけを読めないにし、ほかの様子は返す", async () => {
    const missing = join(tempDir(), "無い作業ツリー")

    expect(
      await readWorktreeStates([missing, main], tools(fakeTw("MISSING", 6)), noMemory),
    ).toEqual([
      { kind: "unreadable", path: missing },
      { kind: "read", path: main, text: "" },
    ])
  })

  it("印が変わらないあいだの2回目は tw を起こさず、印が進めば起こす", async () => {
    const claims = countingTw()
    let commit = "架空の印1"
    const memory = createClaimedTaskMemory({
      createStampReader: () => () =>
        Promise.resolve({ kind: "present", stamp: { workspace: "/架空/.beads", commit } }),
      now: () => 0,
    })
    const read = () => readWorktreeStates([main], tools(claims.tw), memory)
    const expected = [{ kind: "read", path: main, text: "架空のタスク" }]

    expect(await read()).toEqual(expected)
    expect(await read()).toEqual(expected)
    expect(claims.count()).toBe(1)

    commit = "架空の印2"
    expect(await read()).toEqual(expected)
    expect(claims.count()).toBe(2)
  })
})
