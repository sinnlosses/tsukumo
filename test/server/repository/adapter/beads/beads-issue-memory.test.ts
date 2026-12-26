import { describe, expect, it } from "vitest"

import { createBeadsIssueMemory } from "../../../../../src/server/repository/adapter/beads/beads-issue-memory.ts"
import type {
  BeadsOutcome,
  BeadsStampKey,
} from "../../../../../src/server/repository/adapter/beads/beads-port.ts"

/** 印が動かなくても読み直す間隔（`BEADS_REREAD_INTERVAL_MS`）。 */
const REREAD_INTERVAL_MS = 60_000

const STAMP: BeadsStampKey = { workspace: "/repo-fake/.beads", commit: "c1" }

/** `bd list` の代役と手で進める時計。`outcomes` を順に返し、尽きたら空の一覧を返す。 */
function createHarness(outcomes: readonly BeadsOutcome[] = []) {
  const state = { calls: 0, now: 1_000_000 }
  const read = createBeadsIssueMemory({
    listIssues: () => {
      const outcome = outcomes[state.calls] ?? { kind: "issues", issues: [] }
      state.calls += 1
      return Promise.resolve(outcome)
    },
    now: () => state.now,
  })
  return { read, state }
}

describe("createBeadsIssueMemory", () => {
  it("同じ .beads を見る2つのセッションの同時の読みは、bd list 1回に束ねて同じ一覧を返す", async () => {
    const { read, state } = createHarness()

    const [first, second] = await Promise.all([
      read("/repo-fake", STAMP),
      read("/repo-fake-worktree", STAMP),
    ])

    expect(state.calls).toBe(1)
    expect(second).toBe(first)
    expect(await read("/repo-fake", STAMP)).toBe(first)
  })

  it("読み始めてから60秒を過ぎたら、印が同じでも読み直す", async () => {
    const { read, state } = createHarness()

    await read("/repo-fake", STAMP)
    state.now += REREAD_INTERVAL_MS - 1
    await read("/repo-fake", STAMP)
    expect(state.calls).toBe(1)

    state.now += 1
    await read("/repo-fake", STAMP)
    expect(state.calls).toBe(2)
  })

  it.each([
    ["印が変わる", { ...STAMP, commit: "c2" }],
    ["場所が違う", { ...STAMP, workspace: "/other/.beads" }],
  ])("%sと読み直す", async (_name, next) => {
    const { read, state } = createHarness()

    await read("/repo-fake", STAMP)
    await read("/repo-fake", next)

    expect(state.calls).toBe(2)
  })

  it("時計が戻ったら読み直す", async () => {
    const { read, state } = createHarness()

    await read("/repo-fake", STAMP)
    state.now -= 10_000
    await read("/repo-fake", STAMP)

    expect(state.calls).toBe(2)
  })

  it("読めなかった回は覚えず、次の読みで読み直す", async () => {
    const { read, state } = createHarness([{ kind: "failed" }])

    expect(await read("/repo-fake", STAMP)).toEqual({ kind: "failed" })
    expect(await read("/repo-fake", STAMP)).toMatchObject({ kind: "issues" })

    expect(state.calls).toBe(2)
  })

  it("印が無ければ毎回読む", async () => {
    const { read, state } = createHarness()

    await read("/repo-fake", undefined)
    await read("/repo-fake", undefined)

    expect(state.calls).toBe(2)
  })
})
