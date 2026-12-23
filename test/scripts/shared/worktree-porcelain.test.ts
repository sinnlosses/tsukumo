// `git worktree list --porcelain -z` の欄の読み取りを検証する。git は打たない。

import { describe, expect, test } from "vitest"

import { parseWorktreePorcelain } from "../../../scripts/shared/worktree-porcelain.ts"

/** 欄は NUL で終わり、作業ツリーのあとに空の欄を置く。 */
function porcelain(records: readonly (readonly string[])[]): string {
  return records.map((fields) => `${fields.map((field) => `${field}\0`).join("")}\0`).join("")
}

describe("parseWorktreePorcelain", () => {
  test("作業ツリーごとにパス・refs/heads/ を外した枝・detached・locked・bare・prunable を読む", () => {
    const output = porcelain([
      ["worktree /架空/本体.git", "bare"],
      ["worktree /架空/枝つき", "HEAD 0123", "branch refs/heads/feature/x"],
      ["worktree /架空/切り離し", "HEAD 4567", "detached"],
      ["worktree /架空/鍵つき", "HEAD 89ab", "detached", "locked"],
      ["worktree /架空/理由\nつき", "HEAD cdef", "detached", "locked 使用中"],
      [
        "worktree /架空/消えた",
        "HEAD 0000",
        "branch refs/heads/gone",
        "prunable gitdir file points to non-existent location",
      ],
    ])

    const plain = { detached: false, locked: false, bare: false, prunable: false }
    expect(parseWorktreePorcelain(output)).toStrictEqual([
      { ...plain, path: "/架空/本体.git", bare: true },
      { ...plain, path: "/架空/枝つき", branch: "feature/x" },
      { ...plain, path: "/架空/切り離し", detached: true },
      { ...plain, path: "/架空/鍵つき", detached: true, locked: true },
      { ...plain, path: "/架空/理由\nつき", detached: true, locked: true },
      { ...plain, path: "/架空/消えた", branch: "gone", prunable: true },
    ])
  })
})
