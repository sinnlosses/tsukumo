import { describe, expect, it } from "vitest"

import type {
  BeadsIssue,
  BeadsOutcome,
  BeadsStampKey,
} from "../../../../../src/server/repository/adapter/beads/beads-port.ts"
import { GIT_TIMEOUT_MS } from "../../../../../src/server/repository/adapter/git.ts"
import {
  createShareClock,
  settle,
  testBeadsIssueShare,
  useShareDir,
  type ShareClock,
} from "../../../../fixture/beads-issue-share.ts"

/** 印が動かなくても読み直す間隔（`BEADS_REREAD_INTERVAL_MS`）。 */
const REREAD_INTERVAL_MS = 60_000

/** 生きている書き手の読みの最長（`bd list` の2段で、それぞれ `GIT_TIMEOUT_MS` で切れる）。これより前に錠を奪わない。 */
const LONGEST_LIVE_WRITE_MS = 2 * GIT_TIMEOUT_MS

const CWD = "/repo-fake"

const STAMP: BeadsStampKey = { workspace: "/repo-fake/.beads", commit: "c1" }

const FICTIONAL_ISSUE: BeadsIssue = {
  id: "t-001",
  title: "架空",
  status: "open",
  blockedBy: [],
  labels: [],
  importance: "normal",
  urgency: "normal",
  draft: false,
  createdAtEpochMilliseconds: 0,
  description: "架空の本文",
  acceptanceCriteria: "",
  notes: "",
}

const dir = useShareDir()

/** 部屋の間で数える `bd list` の代役。`outcomes` を順に返し、尽きたら課題1件を返す。 */
function countedList(outcomes: readonly BeadsOutcome[] = []) {
  const state = { calls: 0 }
  const listIssues = (): Promise<BeadsOutcome> => {
    const outcome = outcomes[state.calls] ?? { kind: "issues", issues: [FICTIONAL_ISSUE] }
    state.calls += 1
    return Promise.resolve(outcome)
  }
  return { listIssues, state }
}

function room(
  listIssues: (cwd: string) => Promise<BeadsOutcome>,
  clock: ShareClock,
): ReturnType<typeof testBeadsIssueShare> {
  return testBeadsIssueShare({ dir, listIssues, clock })
}

describe("createBeadsIssueShare", () => {
  it("同じ置き場の部屋2つが同じ印で読むと、bd list は1回で、同時の読みも記録を待って同じ一覧を受け取る", async () => {
    const { listIssues, state } = countedList()
    const clock = createShareClock()
    const first = room(listIssues, clock)
    const second = room(listIssues, clock)

    const [fromFirst, fromSecond] = await Promise.all([first(CWD, STAMP), second(CWD, STAMP)])
    await settle()
    const later = await Promise.all([first(CWD, STAMP), second(CWD, STAMP)])

    expect(state.calls).toBe(1)
    expect(fromSecond).toEqual(fromFirst)
    expect(later).toEqual([fromFirst, fromFirst])
  })

  it("先に読んだ部屋の記録を、あとから起きた部屋が読まずに使う", async () => {
    const { listIssues, state } = countedList()
    const clock = createShareClock()

    const fromFirst = await room(listIssues, clock)(CWD, STAMP)
    await settle()
    const fromLater = await room(listIssues, clock)(CWD, STAMP)

    expect(state.calls).toBe(1)
    expect(fromLater).toEqual(fromFirst)
  })

  it("記録を経た読みにも、エピックの印と親が残る", async () => {
    const issues: readonly BeadsIssue[] = [
      { ...FICTIONAL_ISSUE, id: "gh-1", isEpic: true },
      { ...FICTIONAL_ISSUE, id: "gh-2", parentIds: ["gh-1"] },
    ]
    const { listIssues, state } = countedList([{ kind: "issues", issues }])
    const clock = createShareClock()

    await room(listIssues, clock)(CWD, STAMP)
    await settle()
    const fromLater = await room(listIssues, clock)(CWD, STAMP)

    expect(state.calls).toBe(1)
    expect(fromLater).toEqual({ kind: "issues", issues })
  })

  it("中身が変わらないあいだは同じ参照を返し、同時の読みは1回に束ねる", async () => {
    const { listIssues, state } = countedList()
    const read = room(listIssues, createShareClock())

    const [first, second] = await Promise.all([read(CWD, STAMP), read(CWD, STAMP)])

    expect(state.calls).toBe(1)
    expect(second).toBe(first)
    expect(await read(CWD, STAMP)).toBe(first)
  })

  it("書き手が錠を残したまま止まっても、待つ部屋は錠の古さの上限で抜けて自分で読む", async () => {
    const clock = createShareClock()
    const stuck = room(() => new Promise<BeadsOutcome>(() => {}), clock)
    const { listIssues, state } = countedList()
    const startedAt = clock.now()

    void stuck(CWD, STAMP)
    await settle()
    const outcome = await room(listIssues, clock)(CWD, STAMP)

    expect(outcome).toEqual({ kind: "issues", issues: [FICTIONAL_ISSUE] })
    expect(state.calls).toBe(1)
    expect(clock.now() - startedAt).toBeGreaterThan(LONGEST_LIVE_WRITE_MS)
    expect(clock.now() - startedAt).toBeLessThan(REREAD_INTERVAL_MS)
  })

  describe("新しさ", () => {
    it("どの部屋の読みでも、読み始めてから60秒を過ぎたら印が同じでも読み直す", async () => {
      const { listIssues, state } = countedList()
      const clock = createShareClock()
      const first = room(listIssues, clock)
      const second = room(listIssues, clock)

      await first(CWD, STAMP)
      await settle()
      clock.advance(REREAD_INTERVAL_MS - 1)
      await second(CWD, STAMP)
      await first(CWD, STAMP)
      expect(state.calls).toBe(1)

      clock.advance(1)
      await second(CWD, STAMP)
      await settle()
      await first(CWD, STAMP)
      expect(state.calls).toBe(2)
    })

    it("印が変わると次の読みで読み直す", async () => {
      const { listIssues, state } = countedList()
      const clock = createShareClock()
      const first = room(listIssues, clock)
      const second = room(listIssues, clock)

      await first(CWD, STAMP)
      await settle()
      await second(CWD, { ...STAMP, commit: "c2" })

      expect(state.calls).toBe(2)
    })

    it("時計が戻ったら読み直す", async () => {
      const { listIssues, state } = countedList()
      const clock = createShareClock()
      const read = room(listIssues, clock)

      await read(CWD, STAMP)
      clock.advance(-10_000)
      await read(CWD, STAMP)

      expect(state.calls).toBe(2)
    })
  })

  it("場所が違えば分けない", async () => {
    const { listIssues, state } = countedList()
    const clock = createShareClock()

    await room(listIssues, clock)(CWD, STAMP)
    await settle()
    await room(listIssues, clock)(CWD, { ...STAMP, workspace: "/other/.beads" })

    expect(state.calls).toBe(2)
  })

  it("読めなかった回は分けも覚えもせず、次の読みで読み直す", async () => {
    const { listIssues, state } = countedList([{ kind: "failed" }])
    const clock = createShareClock()

    expect(await room(listIssues, clock)(CWD, STAMP)).toEqual({ kind: "failed" })
    await settle()
    expect(await room(listIssues, clock)(CWD, STAMP)).toMatchObject({ kind: "issues" })

    expect(state.calls).toBe(2)
  })

  it("印が無ければ毎回読む", async () => {
    const { listIssues, state } = countedList()
    const read = room(listIssues, createShareClock())

    await read(CWD, undefined)
    await read(CWD, undefined)

    expect(state.calls).toBe(2)
  })
})
