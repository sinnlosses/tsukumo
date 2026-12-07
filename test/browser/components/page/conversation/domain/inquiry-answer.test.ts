import { describe, expect, it } from "vitest"

import { optionRows } from "../../../../../../src/browser/components/page/conversation/domain/inquiry-answer.ts"
import { option, question } from "../../../../../fixture/inquiry-pending.ts"

describe("optionRows", () => {
  it("選択肢はラベルの辞書順に並べ（送られた順ではない）、番号は並べ替えたあとの並びで 1 から振る", () => {
    const rows = optionRows(
      question({ options: [option("C案"), option("A案"), option("B案")] }),
      [],
      [],
    )

    expect(rows.map((row) => [row.number, row.label])).toEqual([
      [1, "A案"],
      [2, "B案"],
      [3, "C案"],
    ])
  })

  it("自由入力（その他）の選択肢は札に出さない（自由入力は入力欄が担う）", () => {
    const rows = optionRows(question({ options: [option("その他"), option("A案")] }), [], [])

    expect(rows.map((row) => row.label)).toEqual(["A案"])
  })

  it("ラベル末尾の (Recommended) は字から外しておすすめの印にする（答えは元のラベル）", () => {
    const [first, second] = optionRows(
      question({ options: [option("A案 (Recommended)"), option("B案")] }),
      [],
      [],
    )

    expect(first?.label).toBe("A案 (Recommended)")
    expect(first?.text).toBe("A案")
    expect(first?.recommended).toBe(true)
    expect(second?.recommended).toBe(false)
  })
})
