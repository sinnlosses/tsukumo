import { describe, expect, it } from "vitest"

import {
  countPorcelainLines,
  defaultBranchOf,
  parseAheadBehind,
  worktreeStateTextOf,
} from "../../../../src/server/worktree/core/worktree-state-text.ts"

describe("worktreeStateTextOf", () => {
  const none = { ahead: 0, behind: 0, uncommitted: 0, tasks: [] }

  it.each([
    {
      progress: { ahead: 3, behind: 1, uncommitted: 5, tasks: ["架空の甲", "架空の乙"] },
      text: "↑3 ↓1・未コミット 5・架空の甲 架空の乙",
    },
    { progress: { ...none, behind: 4 }, text: "↓4" },
    { progress: { ...none, uncommitted: 1 }, text: "未コミット 1" },
    { progress: none, text: "" },
  ])("0 件の項を省いて「$text」を組む", ({ progress, text }) => {
    expect(worktreeStateTextOf(progress)).toBe(text)
  })
})

describe("git の出力の読み方", () => {
  it("rev-list の件数を読み、形が違えば読めない", () => {
    expect(parseAheadBehind("3\t1\n")).toEqual({ ahead: 3, behind: 1 })
    expect(parseAheadBehind("架空の出力")).toBeUndefined()
  })

  it("status の行を数え、空行は数えない", () => {
    expect(countPorcelainLines(" M a.ts\n?? b.ts\n")).toBe(2)
    expect(countPorcelainLines("")).toBe(0)
  })

  it("origin/HEAD の指す先を既定のブランチにし、空なら手元の main にする", () => {
    expect(defaultBranchOf("origin/trunk\n")).toBe("origin/trunk")
    expect(defaultBranchOf("")).toBe("main")
  })
})
