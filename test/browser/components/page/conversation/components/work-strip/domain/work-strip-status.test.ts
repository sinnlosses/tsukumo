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
    laneSettle: { kind: "open" },
  })
  return { heading, shortHeading }
}

function laneOf(
  result: Parameters<typeof workStripStatusOf>[0]["result"],
  laneSettle: Parameters<typeof workStripStatusOf>[0]["laneSettle"],
) {
  const { heading, statement, statementTone } = workStripStatusOf({
    result,
    phaseName: "架空のフェーズ",
    planned: true,
    pending: [],
    laneSettle,
  })
  return { heading, statement, statementTone }
}

describe("workStripStatusOf のレーンの決着", () => {
  it("止めたレーンは「<フェーズの名前>で止めた」と、失敗の色の止めた事情を出す", () => {
    expect(laneOf("working", { kind: "stopped", reason: "応答が止まった" })).toEqual({
      heading: "架空のフェーズで止めた",
      statement: "応答が止まった",
      statementTone: "ng",
    })
  })

  it("止めた事情が空なら、一文を出さず色も静かなまま", () => {
    expect(laneOf("background", { kind: "stopped", reason: "" })).toEqual({
      heading: "架空のフェーズで止めた",
      statement: "",
      statementTone: "quiet",
    })
  })

  it("済んだレーンは「マージ済み」で一文を出さない", () => {
    expect(laneOf("working", { kind: "merged" })).toEqual({
      heading: "マージ済み",
      statement: "",
      statementTone: "quiet",
    })
  })

  it("決着していないレーンは今のフェーズの名前のまま", () => {
    expect(laneOf("working", { kind: "open" })).toEqual({
      heading: "架空のフェーズ",
      statement: "",
      statementTone: "quiet",
    })
  })

  it("答え待ちは、止めたレーンを出していても会話の状態の見出しのまま", () => {
    expect(laneOf("awaiting-answer", { kind: "stopped", reason: "失敗した" }).heading).toBe(
      "返事を待っています",
    )
  })
})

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
