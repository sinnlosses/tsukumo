import { describe, expect, it } from "vitest"

import {
  barLengthOf,
  heatLevelOf,
  isHeatPeak,
  isShortChange,
  matrixCellOf,
  matrixLegendStatuses,
  tableHeatOf,
  tableLayoutOf,
  tableTotalsOf,
  tagToneOf,
} from "../../../../../src/browser/features/report/domain/table-layout.ts"
import type { LeafComponent } from "../../../../../src/shared/report/report-block.ts"

type TableBlock = Extract<LeafComponent, { readonly kind: "table" }>
type MatrixBlock = Extract<LeafComponent, { readonly kind: "matrix" }>

function table(
  columns: readonly string[],
  rows: TableBlock["rows"],
  legend: TableBlock["legend"] = [],
): TableBlock {
  return { kind: "table", title: "", columns, rows, rest: "", legend, fold: "", aside: "" }
}

describe("tableLayoutOf", () => {
  it("列の数だけ揃え・棒・状態の列を返す", () => {
    const layout = tableLayoutOf(
      table(
        ["名前", "件数", "状態"],
        [
          ["架空のA", "10", { status: "ok", text: "良好" }],
          ["架空のB", "5", { status: "ng", text: "不良" }],
        ],
      ),
    )

    expect(layout.aligns).toEqual(["left", "right", "left"])
    expect(layout.bars).toEqual([{ kind: "none" }, { kind: "bar", max: 10 }, { kind: "none" }])
    expect(layout.statusColumns).toEqual([false, false, true])
  })

  it.each([
    ["行が 1 つ", [["架空", "10"]]],
    [
      "負の数がある",
      [
        ["架空のA", "-1"],
        ["架空のB", "5"],
      ],
    ],
    [
      "最大値が 0",
      [
        ["架空のA", "0"],
        ["架空のB", "0"],
      ],
    ],
    [
      "数でない字が混じる",
      [
        ["架空のA", "10"],
        ["架空のB", "約5"],
      ],
    ],
    [
      "変わったセルが混じる",
      [
        ["架空のA", "10"],
        ["架空のB", { from: "3", to: "5" }],
      ],
    ],
  ] as const)("棒を出さない: %s", (_, rows) => {
    const layout = tableLayoutOf(table(["名前", "件数"], rows))

    expect(layout.bars[1]).toEqual({ kind: "none" })
  })

  it.each([
    ["変更前", "変更後"],
    ["Before", "After"],
  ])("前後の対の列（%s・%s）は共通の最大を基準にし、半分の値は半分の棒になる", (before, after) => {
    const layout = tableLayoutOf(
      table(
        ["名前", before, after, "件数"],
        [
          ["架空のA", "8", "4", "30"],
          ["架空のB", "6", "3", "10"],
        ],
      ),
    )
    const [, left, right, other] = layout.bars

    expect([left, right, other]).toEqual([
      { kind: "bar", max: 8 },
      { kind: "bar", max: 8 },
      { kind: "bar", max: 30 },
    ])
    expect(barLengthOf(right ?? { kind: "none" }, "4")).toBe(
      (barLengthOf(left ?? { kind: "none" }, "8") ?? 0) / 2,
    )
  })

  it("全行が同じ値の列は棒を出さず、対の相手の基準には値が入る", () => {
    const layout = tableLayoutOf(
      table(
        ["名前", "前", "後"],
        [
          ["架空のA", "2", "4"],
          ["架空のB", "3", "4"],
        ],
      ),
    )

    expect(layout.bars).toEqual([{ kind: "none" }, { kind: "bar", max: 4 }, { kind: "none" }])
  })

  it("1から1ずつ増える整数の列は順番とみなし、右に揃えたまま棒を出さない", () => {
    const layout = tableLayoutOf(
      table(
        ["順", "件数"],
        [
          ["1", "30"],
          ["2", "10"],
          ["3", "20"],
        ],
      ),
    )

    expect(layout.aligns).toEqual(["right", "right"])
    expect(layout.bars).toEqual([{ kind: "none" }, { kind: "bar", max: 30 }])
  })

  it.each([
    ["0から始まる", ["0", "1", "2"], 2],
    ["2から始まる", ["2", "3", "4"], 4],
    ["途中が飛ぶ", ["1", "2", "4"], 4],
    ["下から並ぶ", ["3", "2", "1"], 3],
    ["% が付く", ["1%", "2%", "3%"], 3],
  ])("%s数の列は順番とみなさず、棒を出す", (_, values, max) => {
    const layout = tableLayoutOf(
      table(
        ["名前", "値"],
        values.map((value) => ["架空", value]),
      ),
    )

    expect(layout.bars[1]).toEqual({ kind: "bar", max })
  })

  it("短すぎる棒は描かない", () => {
    expect(barLengthOf({ kind: "bar", max: 100 }, "10")).toBeUndefined()
    expect(barLengthOf({ kind: "bar", max: 100 }, "20")).toBe(1)
  })

  it.each([
    ["符号", ["-2.1", "+0.1", "0"]],
    ["符号と %", ["+0%", "-59%"]],
    ["通貨", ["$760", "¥0"]],
    ["単位", ["$1.0416/時", "$0.41/時", "—"]],
    ["空けた単位", ["64 GiB", "32 GB"]],
    ["概数の印", ["約69GB", "およそ 1,200", "〜30%", "268GB"]],
    ["概数の印（単位なし）", ["約5", "約10"]],
  ])("%s を持つ数の列は右に揃え、棒は出さない", (_, values) => {
    const layout = tableLayoutOf(
      table(
        ["名前", "値"],
        values.map((value) => ["架空", value]),
      ),
    )

    expect(layout.aligns[1]).toBe("right")
    expect(layout.bars[1]).toEqual({ kind: "none" })
  })

  it.each([
    ["2つの量を足した字", ["8 GiB＋32 GiB", "64 GiB"]],
    ["空の印だけ", ["—", "-"]],
    ["概数の印の後ろが数でない字", ["約束", "約5"]],
  ])("%s の列は左に揃える", (_, values) => {
    const layout = tableLayoutOf(
      table(
        ["名前", "値"],
        values.map((value) => ["架空", value]),
      ),
    )

    expect(layout.aligns[1]).toBe("left")
  })

  it("前と後がどちらも数の変化セルだけの列は右に揃え、棒は出さない", () => {
    const layout = tableLayoutOf(
      table(
        ["名前", "件数"],
        [
          ["架空のA", { from: "3", to: "5" }],
          ["架空のB", { from: "1", to: "2" }],
        ],
      ),
    )

    expect(layout.aligns[1]).toBe("right")
    expect(layout.bars[1]).toEqual({ kind: "none" })
  })

  it("凡例は字の無い状態のセルがある状態だけを ok・warn・ng の順で返す", () => {
    const layout = tableLayoutOf(
      table(
        ["名前", "状態"],
        [
          ["架空のA", { status: "ng", text: "" }],
          { cells: ["架空のB", { status: "ok", text: " " }], emphasis: true },
          ["架空のC", { status: "warn", text: "保留" }],
        ],
      ),
    )

    expect(layout.legendStatuses).toEqual(["ok", "ng"])
  })

  it("字を持つ状態のセルだけの表は凡例を出さない", () => {
    const layout = tableLayoutOf(
      table(
        ["名前", "状態"],
        [
          ["架空のA", { status: "ng", text: "不良" }],
          ["架空のB", { status: "ok", text: "良好" }],
        ],
      ),
    )

    expect(layout.legendStatuses).toEqual([])
  })

  it("字の無いどの状態のセルも凡例に残る（1 つでも欠けたら落ちる）", () => {
    const statuses = ["ok", "warn", "ng"] as const
    const layout = tableLayoutOf(
      table(
        ["名前", "状態"],
        statuses.map((status) => ["架空", { status, text: "" }]),
      ),
    )

    expect(layout.legendStatuses).toEqual(statuses)
  })
})

describe("札の色と色の凡例", () => {
  const LEGEND: TableBlock["legend"] = [
    { tone: "b", label: "架空の分類B" },
    { tone: "a", label: "架空の分類A" },
    { tone: "c", label: "使わない分類" },
  ]

  it("色の凡例は、表の札が使う色の項目だけを書き手の順で返す", () => {
    const layout = tableLayoutOf(
      table(
        ["名前", "分類"],
        [
          ["架空のA", { tag: "甲", tone: "a" }],
          ["架空のB", { tag: "乙", tone: "b" }],
          ["架空のC", { tag: "丙", tone: "d" }],
          ["架空のD", { tag: "丁" }],
        ],
        LEGEND,
      ),
    )

    expect(layout.legendTones).toEqual([
      { tone: "b", label: "架空の分類B" },
      { tone: "a", label: "架空の分類A" },
    ])
  })

  it("凡例の無い表は、色の字を書いた札でも色の凡例を出さない", () => {
    const layout = tableLayoutOf(table(["名前", "分類"], [["架空のA", { tag: "甲", tone: "a" }]]))

    expect(layout.legendTones).toEqual([])
  })

  it.each<[string, { readonly tag: string; readonly tone?: "a" | "d" }, string]>([
    ["凡例にある色の字", { tag: "甲", tone: "a" }, "a"],
    ["凡例に無い色の字", { tag: "甲", tone: "d" }, "none"],
    ["色の字の無い札", { tag: "甲" }, "none"],
  ])("%s の札の色", (_, cell, expected) => {
    expect(tagToneOf(cell, LEGEND)).toBe(expected)
  })

  it("凡例の無い表では、色の字を書いた札も1色", () => {
    expect(tagToneOf({ tag: "甲", tone: "a" }, [])).toBe("none")
  })
})

describe("濃淡と合計", () => {
  const WEEK: TableBlock = {
    ...table(
      ["曜日", "0-6", "6-12", "12-18"],
      [
        ["月", "2", "9", "6"],
        ["火", "1", "12", "8"],
        ["水", "3", "41", "22"],
      ],
    ),
    heat: { from: 1, to: 3 },
    totals: true,
  }

  it("範囲の最大値を6等分した帯で段を決め、最大のセルだけが山になる", () => {
    const heat = tableHeatOf(WEEK)
    if (heat.kind !== "heat") throw new Error("濃淡が無い")

    expect(heat.max).toBe(41)
    expect(["2", "6", "8", "22", "41"].map((cell) => heatLevelOf(heat, cell))).toEqual([
      0, 0, 1, 3, 5,
    ])
    expect(["41", "22"].map((cell) => isHeatPeak(heat, cell))).toEqual([true, false])
  })

  it("最大値が 0 なら段はどれも 0 で山は無い", () => {
    const heat = tableHeatOf({ ...WEEK, rows: [["月", "0", "0", "0"]] })
    if (heat.kind !== "heat") throw new Error("濃淡が無い")

    expect(heatLevelOf(heat, "0")).toBe(0)
    expect(isHeatPeak(heat, "0")).toBe(false)
  })

  it("濃淡の範囲の列には棒を出さず、範囲の外の数の列には出す", () => {
    const layout = tableLayoutOf({
      ...table(
        ["名前", "甲", "乙"],
        [
          ["架空のA", "1", "3"],
          ["架空のB", "2", "4"],
        ],
      ),
      heat: { from: 1, to: 1 },
    })

    expect(layout.bars).toEqual([{ kind: "none" }, { kind: "none" }, { kind: "bar", max: 4 }])
  })

  it("行の合計・列の合計・総計を範囲のセルから足す", () => {
    expect(tableTotalsOf(WEEK)).toEqual({
      kind: "totals",
      rows: ["17", "21", "66"],
      columns: ["6", "62", "36"],
      grand: "104",
    })
  })

  it("合計は渡した行だけを足す", () => {
    const totals = tableTotalsOf({ ...WEEK, rows: WEEK.rows.slice(0, 1) })

    expect(totals).toEqual({ kind: "totals", rows: ["17"], columns: ["2", "9", "6"], grand: "17" })
  })

  it("小数の桁はセルのいちばん長い桁に、桁区切りはセルにあれば付ける", () => {
    const totals = tableTotalsOf({
      ...table(
        ["名前", "甲", "乙"],
        [
          ["架空のA", "1,200.5", "0.25"],
          ["架空のB", "800", "1"],
        ],
      ),
      heat: { from: 1, to: 2 },
      totals: true,
    })

    expect(totals).toEqual({
      kind: "totals",
      rows: ["1,200.75", "801.00"],
      columns: ["2,000.50", "1.25"],
      grand: "2,001.75",
    })
  })

  it.each([
    ["濃淡が無い", { ...WEEK, heat: undefined }],
    ["合計の欄が無い", { ...WEEK, totals: undefined }],
  ])("合計を出さない: %s", (_, block) => {
    expect(tableTotalsOf(block)).toEqual({ kind: "none" })
  })
})

describe("matrixLegendStatuses", () => {
  it("格子に出た状態だけを ok・warn・ng・na の順で返す", () => {
    const block: MatrixBlock = {
      kind: "matrix",
      title: "",
      columns: ["甲", "乙"],
      rows: [
        { name: "架空のA", cells: ["na", "ok"] },
        { name: "架空のB", cells: ["ng", "ok"] },
      ],
      fold: "",
      aside: "",
    }

    expect(matrixLegendStatuses(block)).toEqual(["ok", "ng", "na"])
  })

  it("補足付きのセルの状態も凡例に出す", () => {
    const block: MatrixBlock = {
      kind: "matrix",
      title: "",
      columns: ["甲"],
      rows: [{ name: "架空のA", cells: [{ status: "warn", note: "7日まで" }] }],
      fold: "",
      aside: "",
    }

    expect(matrixLegendStatuses(block)).toEqual(["warn"])
  })
})

describe("tableLayoutOf の列の幅", () => {
  const LONG_TEXT = "架空の常駐の1サーバを完成させて、全部のセッションを1つに載せる"
  const LONG_PATH = "`src/fictional/architecture/resident-server.ts:88`"

  it.each([
    ["短い語だけの列", ["前提", "コード"], "fit"],
    ["長い文がある列", ["短い", LONG_TEXT], "long"],
    ["長い状態の文がある列", ["短い", { status: "ok", text: LONG_TEXT }], "long"],
    ["inline code のパスと空の印だけの列", [LONG_PATH, "—", "`ARCHIVE_HOST`"], "path"],
    ["パスに地の文が混じる列", [LONG_PATH, "架空の地の文"], "long"],
    ["短いパスだけの列", ["`a/b.ts:1`", "—"], "fit"],
  ] as const)("%s は %s", (_, cells, expected) => {
    const layout = tableLayoutOf(
      table(
        ["列"],
        cells.map((cell) => [cell]),
      ),
    )

    expect(layout.widths).toEqual([expected])
  })
})

describe("tableLayoutOf の狭い幅の形", () => {
  const LONG = "架空の常駐の1サーバを完成させて、全部のセッションを1つに載せる"
  const LONG_PATH = "`src/fictional/architecture/resident-server.ts:88`"

  const oneRow = (cells: readonly (string | { readonly from: string; readonly to: string })[]) =>
    table(
      cells.map((_, index) => `列${String(index + 1)}`),
      [cells],
    )

  it.each([
    ["文の列が無い3列", ["甲", "1", "2"], "keep"],
    ["文の列が無い4列", ["甲", "1", "2", "3"], "tight"],
    ["文の列が1つの5列", [LONG, "1", "2", "3", "4"], "keep"],
    ["文の列が2つ", ["甲", LONG, LONG], "records"],
    ["文の列が3つ", ["甲", LONG, LONG, LONG], "records"],
    ["1列目も文の列に数える", [LONG, LONG], "records"],
    ["パスの列も文の列に数える", ["甲", LONG_PATH, LONG], "records"],
  ] as const)("%s は %s", (_, cells, expected) => {
    expect(tableLayoutOf(oneRow(cells)).narrow.kind).toBe(expected)
  })

  it.each([
    ["文の列が2つある濃淡の表", ["甲", LONG, LONG, "3"], { heat: { from: 3, to: 3 } }],
    ["3列の濃淡の表", ["甲", "1", "2"], { heat: { from: 1, to: 2 } }],
    ["合計のある3列の濃淡の表", ["甲", "1", "2"], { heat: { from: 1, to: 2 }, totals: true }],
  ] as const)("%s は余白を詰める", (_, cells, fields) => {
    const block: TableBlock = { ...oneRow(cells), ...fields }

    expect(tableLayoutOf(block).narrow.kind).toBe("tight")
  })

  it("右揃えの列・濃淡の列・全部のセルが短い列だけ、最小の幅を外す", () => {
    const layout = tableLayoutOf({
      ...table(
        ["名前", "件数", "濃淡", "短い変化", "長い変化", "混じる"],
        [
          ["架空の長めの名前その1", "1,234,567,890", "1", { from: "旧", to: "新" }, "甲", "甲"],
          [
            "乙",
            "2",
            "未計測",
            "甲",
            { from: "旧", to: "架空の新しい長い呼び名" },
            "8字を超える値の列",
          ],
        ],
      ),
      heat: { from: 2, to: 2 },
    })

    expect(layout.narrow).toEqual({
      kind: "tight",
      slim: [false, true, true, true, false, false],
    })
  })
})

describe("isShortChange", () => {
  it.each([
    ["30", "60", true],
    ["1.2GB", "0.9GB", true],
    ["架空の古い長い呼び名", "新", false],
    ["旧", "架空の新しい長い呼び名", false],
  ] as const)("%s → %s は %s", (from, to, expected) => {
    expect(isShortChange(from, to)).toBe(expected)
  })
})

describe("matrixCellOf", () => {
  it.each([
    ["状態だけのセル", "ok", { status: "ok", note: "" }],
    ["補足付きのセル", { status: "warn", note: "7日まで" }, { status: "warn", note: "7日まで" }],
  ] as const)("%s から状態と補足を取り出す", (_, cell, expected) => {
    expect(matrixCellOf(cell)).toEqual(expected)
  })
})
