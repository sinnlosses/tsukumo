import { describe, expect, it } from "vitest"

import type {
  BeadsOutcome,
  BeadsStampKey,
} from "../../../../../src/server/repository/adapter/beads/beads-port.ts"
import type { BeadsStamp } from "../../../../../src/server/repository/adapter/beads/beads.ts"
import { createTaskBeadsSource } from "../../../../../src/server/repository/adapter/task/task-beads-source.ts"
import {
  createShareClock,
  settle,
  testBeadsIssueShare,
  useShareDir,
} from "../../../../fixture/beads-issue-share.ts"

/** 印が動かなくても読み直す間隔（`BEADS_REREAD_INTERVAL_MS`）。 */
const REREAD_INTERVAL_MS = 60_000

const EMPTY_LIST = {
  kind: "read",
  result: { kind: "known", items: [], omittedClosedCount: 0 },
}

const STAMP: BeadsStampKey = { workspace: "/repo/.beads", commit: "same" }

const dir = useShareDir()

/** 読むたびに `outcomes` を順に返す課題の読み（尽きたら最後を返し続ける）。 */
function readInTurn(outcomes: readonly BeadsOutcome[]) {
  let calls = 0
  return (): Promise<BeadsOutcome> => {
    const outcome = outcomes[Math.min(calls, outcomes.length - 1)] ?? { kind: "failed" }
    calls += 1
    return Promise.resolve(outcome)
  }
}

describe("createTaskBeadsSource", () => {
  it("読む前に取った印を課題の読みへ渡す", async () => {
    const stamps: (BeadsStampKey | undefined)[] = []
    const source = createTaskBeadsSource("/repo", {
      readBeadsIssues: (_cwd, stamp) => {
        stamps.push(stamp)
        return Promise.resolve({ kind: "issues", issues: [] })
      },
      readBeadsStamp: () => Promise.resolve({ kind: "present", stamp: STAMP }),
    })

    await source.read()

    expect(stamps).toEqual([STAMP])
  })

  it("課題の読みが前回と同じ参照を返せば unchanged、違う参照なら読み替える", async () => {
    const same: BeadsOutcome = { kind: "issues", issues: [] }
    const source = createTaskBeadsSource("/repo", {
      readBeadsIssues: readInTurn([same, same, { kind: "issues", issues: [] }]),
      readBeadsStamp: () => Promise.resolve({ kind: "present", stamp: STAMP }),
    })

    expect(await source.read()).toEqual(EMPTY_LIST)
    expect(await source.read()).toEqual({ kind: "unchanged" })
    expect(await source.read()).toEqual(EMPTY_LIST)
  })

  it("読めなかった回のあとは、前と同じ参照が返っても一覧を返し直す", async () => {
    const same: BeadsOutcome = { kind: "issues", issues: [] }
    const source = createTaskBeadsSource("/repo", {
      readBeadsIssues: readInTurn([same, { kind: "failed" }, same, { kind: "timed-out" }, same]),
      readBeadsStamp: () => Promise.resolve({ kind: "present", stamp: STAMP }),
    })

    expect(await source.read()).toEqual(EMPTY_LIST)
    expect(await source.read()).toEqual({ kind: "read", result: { kind: "unknown" } })
    expect(await source.read()).toEqual(EMPTY_LIST)
    expect(await source.read()).toEqual({ kind: "unchanged" })
    expect(await source.read()).toEqual(EMPTY_LIST)
  })

  it(".beads が無いと bd を打たずに「Beads なし」を返し、現れたら読み直す", async () => {
    let beadsStamp: BeadsStamp = { kind: "missing" }
    let calls = 0
    const source = createTaskBeadsSource("/repo", {
      readBeadsIssues: () => {
        calls += 1
        return Promise.resolve({ kind: "issues", issues: [] })
      },
      readBeadsStamp: () => Promise.resolve(beadsStamp),
    })

    expect(await source.read()).toEqual({ kind: "read", result: { kind: "no-beads" } })
    expect(calls).toBe(0)
    beadsStamp = { kind: "present", stamp: STAMP }
    expect(await source.read()).toEqual(EMPTY_LIST)
    expect(calls).toBe(1)
  })

  describe("部屋の間で分ける読みに乗せたときの新しさ", () => {
    function startWithShare(stamp: () => BeadsStampKey | undefined) {
      const clock = createShareClock()
      const listed = { calls: 0 }
      const source = createTaskBeadsSource("/repo", {
        readBeadsIssues: testBeadsIssueShare({
          dir,
          clock,
          listIssues: () => {
            listed.calls += 1
            return Promise.resolve({ kind: "issues", issues: [] })
          },
        }),
        readBeadsStamp: () => Promise.resolve({ kind: "present", stamp: stamp() }),
      })
      return { source, listed, clock }
    }

    it("印が同じなら60秒の前は読まずに unchanged、60秒を過ぎたら読み直す", async () => {
      const { source, listed, clock } = startWithShare(() => STAMP)

      await source.read()
      await settle()
      clock.advance(REREAD_INTERVAL_MS - 1)
      expect(await source.read()).toEqual({ kind: "unchanged" })
      expect(listed.calls).toBe(1)

      clock.advance(1)
      await source.read()
      expect(listed.calls).toBe(2)
    })

    it("印が変われば次の読みで読み直す", async () => {
      let commit = "c1"
      const { source, listed } = startWithShare(() => ({ ...STAMP, commit }))

      await source.read()
      await settle()
      commit = "c2"
      await source.read()

      expect(listed.calls).toBe(2)
    })

    it("印が取れないときは毎回読む", async () => {
      const { source, listed } = startWithShare(() => undefined)

      await source.read()
      await source.read()
      await source.read()

      expect(listed.calls).toBe(3)
    })
  })
})
