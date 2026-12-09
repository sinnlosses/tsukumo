import { describe, expect, it } from "vitest"

import { viewNoticeOf } from "../../../../../../src/browser/components/page/conversation/domain/view-notice.ts"

const WORKING = { pendingActive: false, newestResult: "working" } as const
const ASKING = { pendingActive: true, newestResult: "working" } as const

describe("viewNoticeOf", () => {
  it.each([
    ["awaiting-answer", "awaiting-answer"],
    ["failed", "failed"],
    ["done", "done"],
    ["stopped", "stopped"],
  ] as const)("隠れているあいだに作業中から結果 %s へ変われば %s を上げる", (result, event) => {
    expect(viewNoticeOf(WORKING, { pendingActive: false, newestResult: result }, true)).toBe(event)
  })

  it("お伺いが届くと、結果より先に答え待ちを上げる", () => {
    expect(viewNoticeOf(WORKING, ASKING, true)).toBe("awaiting-answer")
    expect(viewNoticeOf(WORKING, { pendingActive: true, newestResult: "failed" }, true)).toBe(
      "awaiting-answer",
    )
  })

  it("見ているあいだに変わった回は上げない", () => {
    expect(viewNoticeOf(WORKING, { pendingActive: false, newestResult: "done" }, false)).toBe(
      "none",
    )
    expect(viewNoticeOf(WORKING, ASKING, false)).toBe("none")
  })

  it("前のやり取りが閉じていた（読み込み直後の完了・失敗のまま）なら上げない", () => {
    expect(
      viewNoticeOf(
        { pendingActive: false, newestResult: "no-report" },
        { pendingActive: false, newestResult: "done" },
        true,
      ),
    ).toBe("none")
    expect(
      viewNoticeOf(
        { pendingActive: false, newestResult: "done" },
        { pendingActive: false, newestResult: "failed" },
        true,
      ),
    ).toBe("none")
  })

  it("同じ事象のままなら上げない", () => {
    expect(viewNoticeOf(ASKING, { pendingActive: true, newestResult: "failed" }, true)).toBe("none")
  })

  it("作業中から雑談モードの畳み（no-report）へ変わっても上げない", () => {
    expect(viewNoticeOf(WORKING, { pendingActive: false, newestResult: "no-report" }, true)).toBe(
      "none",
    )
  })

  it("答え待ちに答えずに失敗へ変わったら、2回目として失敗を上げる", () => {
    expect(viewNoticeOf(ASKING, { pendingActive: false, newestResult: "failed" }, true)).toBe(
      "failed",
    )
  })
})
