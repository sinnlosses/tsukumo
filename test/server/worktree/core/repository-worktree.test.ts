import { describe, expect, it } from "vitest"

import {
  parseWorktreeList,
  worktreeListOf,
} from "../../../../src/server/worktree/core/repository-worktree.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"
import { fakeWorktreeRepository } from "../../../fixture/worktree-list.ts"

/** `git worktree list --porcelain -z` の形。欄は NUL で終わり、作業ツリーのあとに空の欄を置く。 */
function porcelain(records: readonly (readonly string[])[]): string {
  return records.map((fields) => `${fields.map((field) => `${field}\0`).join("")}\0`).join("")
}

describe("parseWorktreeList", () => {
  it("パスと refs/heads/ を外したブランチを読み、bare と prunable を落とす", () => {
    const output = porcelain([
      ["worktree /架空/本体.git", "bare"],
      ["worktree /架空/本体", "HEAD 0123", "branch refs/heads/main"],
      ["worktree /架空/作業-2", "HEAD 4567", "branch refs/heads/feature/x"],
      ["worktree /架空/消えた", "HEAD 89ab", "branch refs/heads/gone", "prunable 架空の理由"],
      ["worktree /架空/切り離し", "HEAD cdef", "detached"],
      ["worktree /架空/鍵つき", "HEAD 0000", "branch refs/heads/locked", "locked"],
    ])

    expect(parseWorktreeList(output)).toEqual([
      { path: "/架空/本体", branch: "main" },
      { path: "/架空/作業-2", branch: "feature/x" },
      { path: "/架空/切り離し" },
      { path: "/架空/鍵つき", branch: "locked" },
    ])
  })

  it("空の出力は空", () => {
    expect(parseWorktreeList("")).toEqual([])
  })
})

describe("worktreeListOf", () => {
  const repositories = [
    fakeWorktreeRepository({
      worktrees: [
        { path: "/架空/本体", removable: false },
        { path: "/架空/本体/.worktrees/入れ子", removable: true },
        { path: "/架空/作業-2", removable: true },
      ],
    }),
  ]

  it.each([
    {
      name: "cwd を含むうち最も長いパスの作業ツリーに当てる",
      cwd: "/架空/本体/.worktrees/入れ子/src",
      worktree: "/架空/本体/.worktrees/入れ子",
    },
    { name: "外側の cwd は内側に当てない", cwd: "/架空/本体", worktree: "/架空/本体" },
    { name: "名前の頭だけが同じパスには当てない", cwd: "/架空/作業-20", worktree: undefined },
  ])("$name", ({ cwd, worktree }) => {
    const slot = checkedSessionSlot(1)

    expect(worktreeListOf(repositories, [{ slot, cwd }])).toEqual({
      repositories,
      placements: [worktree === undefined ? { slot } : { slot, worktree }],
    })
  })
})
