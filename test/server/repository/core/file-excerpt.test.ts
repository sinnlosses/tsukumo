import { describe, expect, it } from "vitest"

import { excerptLines } from "../../../../src/server/repository/core/file-excerpt.ts"
import {
  MAX_EXCERPT_LINE_LENGTH,
  MAX_EXCERPT_LINES,
  MAX_WHOLE_FILE_LINES,
} from "../../../../src/shared/repository/file-excerpt.ts"

/** 「架空の行 1」から「架空の行 n」までの n 行（末尾に改行）。 */
function numberedText(count: number): string {
  return Array.from({ length: count }, (_, index) => `架空の行 ${index + 1}\n`).join("")
}

/** 全文を運ぶ上限を超える行数のファイル。 */
const LONG_LINE_COUNT = MAX_WHOLE_FILE_LINES + 100
const LONG_TEXT = numberedText(LONG_LINE_COUNT)

function numbersOf(excerpt: ReturnType<typeof excerptLines>): readonly number[] {
  return excerpt.kind === "whole-file" || excerpt.kind === "excerpt"
    ? excerpt.lines.map((line) => line.number)
    : []
}

function linesOf(numbers: readonly number[]) {
  return numbers.map((number) => ({ number, text: `架空の行 ${number}`, truncated: false }))
}

function range(first: number, last: number): readonly number[] {
  return Array.from({ length: last - first + 1 }, (_, index) => first + index)
}

describe("excerptLines", () => {
  it("上限以下のファイルは、行番号の無い頼みでも行番号つきの頼みでも全行を返す", () => {
    const whole = { kind: "whole-file", lines: linesOf(range(1, 20)) }

    expect(excerptLines(numberedText(20), { kind: "file" })).toEqual(whole)
    expect(excerptLines(numberedText(20), { kind: "lines", startLine: 12, endLine: 12 })).toEqual(
      whole,
    )
  })

  it("上限ちょうどの行数までは全行で、1行でも超えたら行番号の無い頼みには全行数だけを返す", () => {
    expect(numbersOf(excerptLines(numberedText(500), { kind: "file" }))).toEqual(range(1, 500))
    expect(excerptLines(numberedText(501), { kind: "file" })).toEqual({
      kind: "too-many-lines",
      lineCount: 501,
    })
  })

  it("上限を超えるファイルで1行を指したら、前後3行と全行数を返す", () => {
    expect(excerptLines(LONG_TEXT, { kind: "lines", startLine: 12, endLine: 12 })).toEqual({
      kind: "excerpt",
      lines: linesOf([9, 10, 11, 12, 13, 14, 15]),
      lineCount: LONG_LINE_COUNT,
    })
  })

  it("上限を超えるファイルの頭と末尾では、はみ出した分を切り詰める", () => {
    expect(numbersOf(excerptLines(LONG_TEXT, { kind: "lines", startLine: 2, endLine: 2 }))).toEqual(
      [1, 2, 3, 4, 5],
    )
    expect(
      numbersOf(
        excerptLines(LONG_TEXT, {
          kind: "lines",
          startLine: LONG_LINE_COUNT,
          endLine: LONG_LINE_COUNT,
        }),
      ),
    ).toEqual(range(LONG_LINE_COUNT - 3, LONG_LINE_COUNT))
  })

  it("上限を超えるファイルで範囲を指したら範囲の前後1行を返し、長い範囲は上限の行数で切る", () => {
    expect(
      numbersOf(excerptLines(LONG_TEXT, { kind: "lines", startLine: 10, endLine: 14 })),
    ).toEqual([9, 10, 11, 12, 13, 14, 15])

    const long = numbersOf(excerptLines(LONG_TEXT, { kind: "lines", startLine: 10, endLine: 35 }))
    expect(long).toHaveLength(MAX_EXCERPT_LINES)
    expect(long[0]).toBe(9)
  })

  it("指した行の頭がファイルの行数を超えたら、ファイルの大きさに関わらず out-of-range と行数を返す", () => {
    expect(excerptLines(numberedText(5), { kind: "lines", startLine: 6, endLine: 6 })).toEqual({
      kind: "out-of-range",
      lineCount: 5,
    })
    expect(excerptLines("", { kind: "lines", startLine: 1, endLine: 1 })).toEqual({
      kind: "out-of-range",
      lineCount: 0,
    })
    expect(
      excerptLines(LONG_TEXT, {
        kind: "lines",
        startLine: LONG_LINE_COUNT + 1,
        endLine: LONG_LINE_COUNT + 1,
      }),
    ).toEqual({ kind: "out-of-range", lineCount: LONG_LINE_COUNT })
  })

  it("範囲の終わりだけがはみ出したら、ある行までを返す", () => {
    expect(
      numbersOf(
        excerptLines(LONG_TEXT, {
          kind: "lines",
          startLine: LONG_LINE_COUNT - 1,
          endLine: LONG_LINE_COUNT + 5,
        }),
      ),
    ).toEqual(range(LONG_LINE_COUNT - 2, LONG_LINE_COUNT))
  })

  it("CRLF の改行は字に残さない", () => {
    expect(excerptLines("架空の一\r\n架空の二\r\n", { kind: "file" })).toEqual({
      kind: "whole-file",
      lines: [
        { number: 1, text: "架空の一", truncated: false },
        { number: 2, text: "架空の二", truncated: false },
      ],
    })
  })

  it("長い行は上限の字数（コードポイント）で切り、切ったことを立てる", () => {
    const wide = "😀".repeat(MAX_EXCERPT_LINE_LENGTH + 5)
    const fit = "あ".repeat(MAX_EXCERPT_LINE_LENGTH)

    expect(excerptLines(`${wide}\n${fit}\n`, { kind: "file" })).toEqual({
      kind: "whole-file",
      lines: [
        { number: 1, text: "😀".repeat(MAX_EXCERPT_LINE_LENGTH), truncated: true },
        { number: 2, text: fit, truncated: false },
      ],
    })
  })
})
