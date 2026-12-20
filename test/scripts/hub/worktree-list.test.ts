// 作業ツリーの一覧の読み取りと、部屋の無い作業ツリーの選び方を検証する。git は打たない。

import { describe, expect, test } from "vitest"

import { parseWorktreeList, owningWorktree } from "../../../scripts/hub/worktree-list.ts"

/** `git worktree list --porcelain -z` の形。欄は NUL で終わり、作業ツリーのあとに空の欄を置く。 */
function porcelain(records: readonly (readonly string[])[]): string {
  return records.map((fields) => `${fields.map((field) => `${field}\0`).join("")}\0`).join("")
}

describe("parseWorktreeList", () => {
  test("作業ツリーごとにパスと refs/heads/ を外したブランチを読み、bare と prunable を落とす", () => {
    const output = porcelain([
      ["worktree /架空/本体.git", "bare"],
      ["worktree /架空/本体", "HEAD 0123", "branch refs/heads/main"],
      ["worktree /架空/作業-2", "HEAD 4567", "branch refs/heads/feature/x"],
      [
        "worktree /架空/消えた",
        "HEAD 89ab",
        "branch refs/heads/gone",
        "prunable gitdir file points to non-existent location",
      ],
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

  test("空の出力（git の外・失敗）は空", () => {
    expect(parseWorktreeList("")).toEqual([])
  })
})

describe("owningWorktree", () => {
  const main = { path: "/架空/本体", branch: "main" }
  const nested = { path: "/架空/本体/.worktrees/lane-1", branch: "lane-1" }
  const sibling = { path: "/架空/作業-2", branch: "作業-2" }

  test("cwd を含む作業ツリーのうち最も長いものに当てる", () => {
    expect(owningWorktree([main, nested, sibling], "/架空/本体/.worktrees/lane-1/src")).toBe(nested)
  })

  test("入れ子の外側の作業ツリーの cwd は、内側の作業ツリーに当たらない", () => {
    expect(owningWorktree([main, nested, sibling], "/架空/本体")).toBe(main)
  })

  test("名前の頭だけが同じディレクトリには当たらない", () => {
    expect(owningWorktree([sibling], "/架空/作業-20")).toBeUndefined()
  })
})
