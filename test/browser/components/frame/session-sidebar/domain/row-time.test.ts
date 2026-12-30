import { describe, expect, it } from "vitest"

import {
  rowTimeOf,
  rowTimeText,
} from "../../../../../../src/browser/components/frame/session-sidebar/domain/row-time.ts"
import type { SessionOverviewInquiry } from "../../../../../../src/shared/session/session-overview.ts"
import { fakeSessionOverview, shownProgress } from "../../../../../fixture/session-overview.ts"

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

const COUNTING = { kind: "counting", startedAt: 100 } as const
const SETTLED = { kind: "settled", startedAt: 100, settledAt: 900 } as const

function denialAt(askedAt: number): SessionOverviewInquiry {
  return {
    kind: "denial",
    id: `denied-${String(askedAt)}`,
    askedAt,
    toolName: "Bash",
    reason: "架空の理由",
  }
}

describe("rowTimeOf", () => {
  it("作業中は依頼を送った時刻からの経過", () => {
    const overview = fakeSessionOverview(1, {
      status: "working",
      progress: shownProgress({ origin: COUNTING }),
    })

    expect(rowTimeOf(overview, "working")).toEqual({ kind: "elapsed", since: 100 })
  })

  it("答え待ちは、いちばん古い答え待ちが届いた時刻からの経過", () => {
    const overview = fakeSessionOverview(1, {
      status: "awaiting-answer",
      progress: shownProgress({ origin: COUNTING }),
      inquiries: [denialAt(700), denialAt(400), denialAt(800)],
    })

    expect(rowTimeOf(overview, "awaiting-answer")).toEqual({ kind: "elapsed", since: 400 })
  })

  it.each(["failed", "done", "done-quiet", "stopped"] as const)(
    "%s は終わった時刻からの「前」",
    (standing) => {
      const overview = fakeSessionOverview(1, { progress: shownProgress({ origin: SETTLED }) })

      expect(rowTimeOf(overview, standing)).toEqual({ kind: "ago", since: 900 })
    },
  )

  it("待機中と、進みの無い会話は時間を出さない", () => {
    expect(
      rowTimeOf(fakeSessionOverview(1, { progress: shownProgress({ origin: SETTLED }) }), "idle"),
    ).toEqual({ kind: "none" })
    expect(
      rowTimeOf(fakeSessionOverview(1, { inquiries: [denialAt(400)] }), "awaiting-answer"),
    ).toEqual({ kind: "none" })
  })
})

describe("rowTimeText", () => {
  it.each([
    [0, "0秒", "0秒前"],
    [59 * SECOND, "59秒", "59秒前"],
    [MINUTE, "1分", "1分前"],
    [HOUR - SECOND, "59分", "59分前"],
    [HOUR, "1時間00分", "1時間前"],
    [25 * HOUR + 5 * MINUTE, "25時間05分", "25時間前"],
    [-5 * SECOND, "0秒", "0秒前"],
  ])("%i ミリ秒の経過は「%s」、終わってからなら「%s」", (passed, elapsed, ago) => {
    const now = HOUR

    expect(rowTimeText({ kind: "elapsed", since: now - passed }, now)).toBe(elapsed)
    expect(rowTimeText({ kind: "ago", since: now - passed }, now)).toBe(ago)
  })
})
