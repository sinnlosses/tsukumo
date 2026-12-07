import { describe, expect, it } from "vitest"

import { workStripStatusOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/work-strip-status.ts"

function shortOf(result: Parameters<typeof workStripStatusOf>[0]["result"]): {
  readonly heading: string
  readonly shortHeading: string
} {
  const { heading, shortHeading } = workStripStatusOf({
    result,
    phaseName: "架空のフェーズ",
    planned: true,
    pending: [],
  })
  return { heading, shortHeading }
}

describe("workStripStatusOf の短い語", () => {
  it("答え待ち・完了・止めた・失敗は、狭い頭で替える短い語を持つ", () => {
    expect(shortOf("awaiting-answer")).toEqual({
      heading: "返事を待っています",
      shortHeading: "答え待ち",
    })
    expect(shortOf("done")).toEqual({ heading: "できました", shortHeading: "完了" })
    expect(shortOf("stopped")).toEqual({ heading: "止めました", shortHeading: "停止" })
    expect(shortOf("failed")).toEqual({ heading: "失敗しました", shortHeading: "失敗" })
  })

  it("作業中は今のフェーズの名前を縮めない", () => {
    expect(shortOf("working")).toEqual({
      heading: "架空のフェーズ",
      shortHeading: "架空のフェーズ",
    })
  })
})
