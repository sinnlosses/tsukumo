import { describe, expect, it } from "vitest"

import { gridColumnCount } from "../../../../../src/browser/features/report/domain/grid-column-count.ts"

/** 本文の字は 14px、列の間は 12px。幅は紙の内側（1400×900 で 724.92px、1920×1080 で 882px）。 */
const measure = (childCount: number, inlineSize: number, maxColumns = childCount) =>
  gridColumnCount({ childCount, maxColumns, inlineSize, fontSize: 14, gap: 12 })

describe("gridColumnCount", () => {
  it("上限があれば、幅に入る数がそれより多くても上限までにする", () => {
    expect(measure(3, 882, 2)).toBe(2)
  })

  it("列の数は1以上で子の数と上限を超えず、2列以上なら1列の幅が下限（14em）以上（総当たり）", () => {
    const upTo = (count: number) => Array.from({ length: count }, (_, index) => index)
    const broken = upTo(8)
      .flatMap((childAt) =>
        upTo(8).flatMap((maxAt) =>
          upTo(201).flatMap((step) =>
            [12, 14, 18].flatMap((fontSize) =>
              [0, 12, 24].map((gap) => ({
                childCount: childAt + 1,
                maxColumns: maxAt + 1,
                inlineSize: step * 7,
                fontSize,
                gap,
              })),
            ),
          ),
        ),
      )
      .filter((input) => {
        const columns = gridColumnCount(input)
        const cell = (input.inlineSize - input.gap * (columns - 1)) / columns
        return (
          columns < 1 ||
          columns > input.childCount ||
          columns > input.maxColumns ||
          (columns >= 2 && cell < 14 * input.fontSize)
        )
      })

    expect(broken.slice(0, 1)).toEqual([])
  })

  it.each([
    ["1400×900 の紙に子 3 つは 3 列", 3, 724.92, 3],
    ["1400×900 の紙に子 4 つは 3＋1 に割らず 2×2", 4, 724.92, 2],
    ["1920×1080 の紙に子 4 つは 4 列", 4, 882, 4],
    ["1920×1080 の紙に子 5 つは 3 と 2", 5, 882, 3],
    ["1920×1080 の紙に子 6 つは 3 と 3", 6, 882, 3],
    ["390×844 の狭い器は 1 列に折り返す", 4, 342, 1],
    ["まだ置かれていない（幅 0）は 1 列", 4, 0, 1],
  ] as const)("%s", (_, childCount, inlineSize, expected) => {
    expect(measure(childCount, inlineSize)).toBe(expected)
  })
})
