import { describe, expect, it } from "vitest"

import { splitNumberUnits } from "../../../../src/browser/domain/report/number-unit.ts"

const keptOf = (text: string): string[] =>
  splitNumberUnits(text).flatMap((part) => (part.kind === "keep" ? [part.value] : []))

describe("数と単位の塊", () => {
  it("空白を挟む単位・時間あたりの単位・桁区切りの件数を塊にする", () => {
    expect(keptOf("8 GiB＋32 GiB で $1.0416/時、1,234,567,890 件を 40 分で処理")).toEqual([
      "8 GiB",
      "32 GiB",
      "$1.0416/時",
      "1,234,567,890 件",
      "40 分",
    ])
  })

  it.each([
    "3 か所",
    "12 ページ",
    "5 名",
    "2 度",
    "1,234 トークン",
    "10 s",
    "8 vCPU",
    "2 週間",
    "5 営業日",
    "3 番目",
    "2 周目",
    "2 案",
    "3 例",
    "12 世代",
    "4 系列",
    "3 段階",
  ])("「%s」を塊にする", (text) => {
    expect(keptOf(`架空の ${text}の分`)).toEqual([text])
  })

  it("数に続けて書いた単位は塊にしない", () => {
    expect(keptOf("2つ目を 40分で 8GiB まで 30% 減らす")).toEqual([])
  })

  it("単位の無い数や、続きのある英単語は塊にしない", () => {
    expect(keptOf("版 3576 の $760 と 8 msg と 3 GBs")).toEqual([])
  })

  it("分けた字をつなぐと元の字になる", () => {
    const text = "容量は 64 GiB、件数は 12 件。"

    expect(
      splitNumberUnits(text)
        .map((part) => part.value)
        .join(""),
    ).toBe(text)
  })
})
