import { describe, expect, it } from "vitest"

import {
  arrowPadding,
  barEndPadding,
  barEndPlace,
  barEndText,
  barLabelRanks,
  barValueFormatOf,
  clearBoxIndex,
  horizontalBarsHeight,
  lineEndLabelLines,
  LABEL_OFFSET,
  lineEndPadding,
  markedRows,
  minForNegativeLabels,
  nameColumnLimit,
  placeNamesInRows,
  placeSeparated,
  referenceLabelLines,
  SERIES_SIDE_PADDING,
  shareLabelRows,
  sharePercentText,
  shareRowLayoutOf,
  shiftIntoArea,
  spreadLabels,
  stageRateTexts,
  type TextBox,
  truncateToWidth,
  wrapItems,
  wrapToWidth,
} from "../../../../../src/browser/features/report/renderer/chart-label-layout.ts"
import { seededRandom } from "../../../../fixture/seeded-random.ts"

const measure = (text: string): number => text.length * 12

describe("注記の折り返し", () => {
  it("幅に収まる字は1行、収まらない字は語の境目で折る", () => {
    expect(wrapToWidth("架空の注記", measure, 100)).toEqual(["架空の注記"])
    expect(wrapToWidth("架空の注記", measure, 36)).toEqual(["架空の", "注記"])
    expect(wrapToWidth("繋ぎ直しと確認作業", measure, 72)).toEqual(["繋ぎ直しと", "確認作業"])
  })

  it("数と単位の間では折らず、語1つが幅を超えるときだけ字で折る", () => {
    expect(wrapToWidth("件数は 12 件", measure, 72)).toEqual(["件数は", "12 件"])
    expect(wrapToWidth("abcdefgh", measure, 36)).toEqual(["abc", "def", "gh"])
  })
})

describe("横棒の高さ", () => {
  it("項目名が1項目の高さに収まれば、項目数 × 1項目の高さに目盛りの分を足す", () => {
    expect(horizontalBarsHeight([1, 1, 1, 1, 1], 32)).toBe(200)
    expect(horizontalBarsHeight([2, 1, 1, 1], 100)).toBe(440)
  })

  it("行が多い項目があれば、全部の帯がその行数の入る高さに広がる", () => {
    expect(horizontalBarsHeight([6, 1, 1, 1], 50)).toBeGreaterThanOrEqual(4 * 6 * 14)
    expect(horizontalBarsHeight([6, 1, 1, 1], 50)).toBeGreaterThan(
      horizontalBarsHeight([1, 1, 1, 1], 50),
    )
  })
})

describe("横棒の項目名の幅の上限", () => {
  it("左右の余白が狭ければ図の幅の4割", () => {
    expect(nameColumnLimit(600, 60)).toBe(240)
  })

  it("値の字で余白が広いときは、Chart.js が軸に許す幅の内側まで狭める", () => {
    expect(nameColumnLimit(316, 90)).toBeLessThan((316 - 90) / 2)
  })
})

describe("値0の項目の行", () => {
  it("幅に収まる項目は1行に並べ、超えるときは項目の区切りで折る", () => {
    const items = ["架空一", "架空二", "架空三"]

    expect(wrapItems("値 0: ", items, measure, 240)).toEqual(["値 0: 架空一・架空二・架空三"])
    expect(wrapItems("値 0: ", items, measure, 160)).toEqual(["値 0: 架空一・架空二", "架空三"])
  })
})

describe("線端の系列名の札", () => {
  const widthsOf = (text: string) =>
    lineEndLabelLines(text, measure, SERIES_SIDE_PADDING).map(measure)

  it("短い名前は1行で、余白が上限より狭い", () => {
    expect(lineEndLabelLines("稼働率（%）", measure, SERIES_SIDE_PADDING)).toEqual(["稼働率（%）"])
    expect(lineEndPadding(widthsOf("稼働率（%）"), SERIES_SIDE_PADDING)).toBeLessThan(
      SERIES_SIDE_PADDING,
    )
  })

  it("長い名前は最後の開き括弧の前で2行に折れ、余白が上限以下", () => {
    expect(lineEndLabelLines("画像の容量（TB）", measure, SERIES_SIDE_PADDING)).toEqual([
      "画像の容量",
      "（TB）",
    ])
    expect(lineEndPadding(widthsOf("画像の容量（TB）"), SERIES_SIDE_PADDING)).toBeLessThanOrEqual(
      SERIES_SIDE_PADDING,
    )
  })

  it("括弧の無い長い名前は1行のままで、余白は上限で止まる", () => {
    const name = "とても長い系列の名前です"
    expect(lineEndLabelLines(name, measure, SERIES_SIDE_PADDING)).toEqual([name])
    expect(lineEndPadding(widthsOf(name), SERIES_SIDE_PADDING)).toBe(SERIES_SIDE_PADDING)
  })

  it("札が無ければ余白は 0", () => {
    expect(lineEndPadding([], SERIES_SIDE_PADDING)).toBe(0)
  })

  it("2行の札と隣の札は縦に重ならない", () => {
    const [first, second] = spreadLabels([100, 102], 14, [28, 14])
    expect((second ?? 0) - (first ?? 0)).toBe(21)
  })
})

describe("基準線の名前の幅の上限", () => {
  const names = [
    "SLO",
    "架空の SLO 目標 99.9%（前四半期の合意値）",
    "架空の SLO 目標 99.9%（前四半期の合意値と、それに続くとても長い補足の説明）",
    "括弧の無いとても長い基準線の名前です",
  ]

  it.each(names)(
    "上限を超える名前は折るか省略記号で切られ、右の余白は上限を超えない: %s",
    (name) => {
      const lines = referenceLabelLines(name, measure, SERIES_SIDE_PADDING)
      expect(lines.length).toBeLessThanOrEqual(2)
      expect(lineEndPadding(lines.map(measure), SERIES_SIDE_PADDING)).toBeLessThanOrEqual(
        SERIES_SIDE_PADDING,
      )
      for (const line of lines) {
        expect(measure(line) + LABEL_OFFSET).toBeLessThanOrEqual(SERIES_SIDE_PADDING)
      }
    },
  )

  it("収まる名前はそのまま、収まらない行は末尾が省略記号になる", () => {
    expect(referenceLabelLines("SLO", measure, SERIES_SIDE_PADDING)).toEqual(["SLO"])
    expect(
      referenceLabelLines("括弧の無いとても長い基準線の名前です", measure, SERIES_SIDE_PADDING),
    ).toHaveLength(1)
    expect(
      referenceLabelLines("括弧の無いとても長い基準線の名前です", measure, SERIES_SIDE_PADDING)[0],
    ).toMatch(/…$/)
  })
})

describe("横棒の基準線の名前の置き方", () => {
  const labels = ["60 目標", "61 警告", "62 注意", "100 上限"]
  const widths = labels.map(measure)

  it.each([390, 1400])(
    "60・61・62・100 の4本を図の幅 %i で置くと、名前が重ならず両端の外へ出ない",
    (total) => {
      const ats = [0.6, 0.61, 0.62, 1].map((ratio) => ratio * (total - 40) + 20)
      const places = placeNamesInRows(ats, widths, total, 14)
      places.forEach(({ x, row }, index) => {
        const half = (widths[index] ?? 0) / 2
        expect(x - half).toBeGreaterThanOrEqual(0)
        expect(x + half).toBeLessThanOrEqual(total)
        places.slice(index + 1).forEach((other, offset) => {
          if (other.row !== row) {
            return
          }
          const otherHalf = (widths[index + 1 + offset] ?? 0) / 2
          expect(Math.abs(other.x - x)).toBeGreaterThanOrEqual(half + otherHalf)
        })
      })
    },
  )

  it("1段に収まらないときは次の段へ出す", () => {
    const places = placeNamesInRows([100, 101, 102, 103], widths, 250, 14)
    expect(Math.max(...places.map(({ row }) => row))).toBeGreaterThan(0)
  })
})

describe("shareLabelRows", () => {
  it("幅に収まる部分は棒の中に、部分の中心へ置く", () => {
    expect(
      shareLabelRows(
        [
          { width: 200, textWidth: 100 },
          { width: 100, textWidth: 60 },
        ],
        300,
      ),
    ).toEqual([
      { row: -1, left: 50 },
      { row: -1, left: 220 },
    ])
  })

  it("字が幅に収まらない部分は棒の下の凡例にし、値の大きい順に中央へ寄せて並べる", () => {
    expect(
      shareLabelRows(
        [
          { width: 200, textWidth: 100 },
          { width: 10, textWidth: 40 },
          { width: 40, textWidth: 60 },
        ],
        300,
      ),
    ).toEqual([
      { row: -1, left: 50 },
      { row: 0, left: 165 },
      { row: 0, left: 82 },
    ])
  })

  it("凡例は棒の幅を超える手前で次の行へ折り、値の順を崩さない", () => {
    expect(
      shareLabelRows(
        [
          { width: 40, textWidth: 60 },
          { width: 30, textWidth: 60 },
          { width: 20, textWidth: 60 },
          { width: 0, textWidth: 60 },
        ],
        160,
      ),
    ).toEqual([
      { row: 0, left: 2 },
      { row: 0, left: 85 },
      { row: 1, left: 2 },
      { row: 1, left: 85 },
    ])
  })
})

describe("shareRowLayoutOf", () => {
  it.each([
    [1, 0],
    [3, 0],
    [1, 24],
    [2, 24],
  ])("名前 %i 行・注記の高さ %i で、名前も注記も隣の棒と図の端に掛からない", (lines, note) => {
    const bar = 24
    const { band, top, bottom } = shareRowLayoutOf(lines, bar, note)
    const names = lines * 15
    const outside = (band - bar) / 2

    expect(band - bar).toBeGreaterThan(names + note)
    expect(top + outside).toBeGreaterThanOrEqual(names)
    expect(bottom + outside).toBeGreaterThanOrEqual(note)
  })
})

describe("spreadLabels", () => {
  it.each([
    ["近い2つは gap だけ離し、遠いものは動かさない", [10, 12, 100], 14, [10, 24, 100]],
    ["入力と同じ並びで返し、上から順に押し下げる", [50, 10, 12], 14, [50, 10, 24]],
    ["3つ以上が詰まっていれば連鎖して離す", [0, 1, 2], 10, [0, 10, 20]],
  ])("%s", (_name, input, gap, expected) => {
    expect(spreadLabels(input, gap)).toEqual(expected)
  })
})

describe("barValueFormatOf", () => {
  const format = (value: unknown, values: readonly unknown[] = [value]): string =>
    barValueFormatOf(values, "en-US")(value)

  it("同じ図の値は小数の桁をそろえ、長い小数は 2 桁に丸める", () => {
    const values = [4239.696, 2153.333333, 18249]
    expect(values.map(barValueFormatOf(values, "en-US"))).toEqual([
      "4,239.70",
      "2,153.33",
      "18,249.00",
    ])
  })

  it("浮き棒の組の値も含めて桁をそろえる", () => {
    const pairs = [
      [1.5, 3],
      [2, 4],
    ]
    expect(format(3, pairs)).toBe("3.0")
  })

  it("整数だけの図は小数を付けず、桁区切りで書く", () => {
    expect(format(35)).toBe("35")
    expect(format(1_000_000_000_000)).toBe("1,000,000,000,000")
  })

  it("1 より小さい値だけの図は 2 桁より細かく書き、6 桁は出さない", () => {
    expect(format(0.0042)).toBe("0.0042")
    expect(format(0.0000123456)).toBe("0.00001")
  })

  it("数でない値はそのまま書く", () => {
    expect(format("高い")).toBe("高い")
  })
})

describe("barEndText", () => {
  it("系列名が無ければ値だけ、あれば値の前に添える", () => {
    const format = barValueFormatOf([1234.5], "en-US")
    expect(barEndText("", 1234.5, format)).toBe("  1,234.5")
    expect(barEndText("架空系列", 1234.5, format)).toBe("架空系列  1,234.5")
  })
})

describe("sharePercentText", () => {
  it("0.1 を 0 と書かない", () => {
    expect(sharePercentText(0.1)).toBe("0.1")
    expect(sharePercentText(0.01)).toBe("<0.1")
  })

  it("0 は 0、42.4 は 42", () => {
    expect(sharePercentText(0)).toBe("0")
    expect(sharePercentText(42.4)).toBe("42")
  })
})

describe("stageRateTexts", () => {
  it("2段目から、前の段に対する割合を書く", () => {
    expect(stageRateTexts([200, 90, 90, 0])).toEqual([undefined, "45%", "100%", "0%"])
  })

  it("少しでも減った段を 100% と書かず、わずかに残った段を 0% と書かない", () => {
    expect(stageRateTexts([10000, 9999, 4])).toEqual([undefined, "99%", "<0.1%"])
  })

  it("前の段が 0 の段は率を持たない", () => {
    expect(stageRateTexts([5, 0, 0])).toEqual([undefined, "0%", undefined])
  })
})

describe("barEndPlace", () => {
  it("負の値の字は縦棒なら棒の端の下、横棒なら棒の端の左に置く", () => {
    expect(barEndPlace(false, -5)).toEqual({ dx: 0, dy: 6, align: "center", baseline: "top" })
    expect(barEndPlace(true, -5)).toEqual({ dx: -6, dy: 0, align: "right", baseline: "middle" })
  })

  it("正の値と 0 は今の置き方のまま", () => {
    for (const value of [0, 5]) {
      expect(barEndPlace(false, value)).toEqual({
        dx: 0,
        dy: -6,
        align: "center",
        baseline: "bottom",
      })
      expect(barEndPlace(true, value)).toEqual({
        dx: 6,
        dy: 0,
        align: "left",
        baseline: "middle",
      })
    }
  })
})

describe("値のラベルの間引き", () => {
  const boxAt = (center: number, width: number): TextBox => ({
    left: center - width / 2,
    right: center + width / 2,
    top: 0,
    bottom: 14,
  })
  const overlap = (a: TextBox, b: TextBox): boolean =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

  it("200 項目の縦棒は、残した字どうしが重ならず、最大・最小・強調は残る", () => {
    const values = Array.from({ length: 200 }, (_, index) => (index * 37) % 101)
    const boxes = values.map((_, index) => boxAt(index * 5 + 3, 30))
    const emphasized = values.map((_, index) => index === 77)
    const offsets = placeSeparated(boxes, barLabelRanks(values, emphasized))
    const kept = boxes.filter((_, index) => offsets[index] !== undefined)
    expect(kept.length).toBeGreaterThan(1)
    kept.forEach((box, at) => {
      kept.slice(at + 1).forEach((other) => expect(overlap(box, other)).toBe(false))
    })
    expect(offsets[values.indexOf(Math.max(...values))]).toBe(0)
    expect(offsets[77]).toBe(0)
    expect(offsets[values.indexOf(Math.min(...values))]).toBe(0)
  })

  it("生成した入力でも、領域へ寄せて置いた残る字どうしは重ならず、左右と上の限りの内側にある", () => {
    const random = seededRandom(3558)
    const broken = Array.from({ length: 1000 }, () => {
      const area = { left: random.int(0, 60), right: random.int(200, 600) }
      const items = Array.from({ length: random.int(1, 24) }, () => {
        const left = random.int(area.left - 40, area.right + 10)
        const top = random.int(0, 80)
        const raw = { left, right: left + random.int(10, 90), top, bottom: top + 14 }
        return { raw, rank: random.int(0, 3), lift: random.int(0, 2) }
      })
      return { area, items, ceiling: random.int(-30, 30) }
    }).filter(({ area, items, ceiling }) => {
      const boxes = items.map(({ raw }) => {
        const by = shiftIntoArea(raw, area.left, area.right)
        return { ...raw, left: raw.left + by, right: raw.right + by }
      })
      const offsets = placeSeparated(
        boxes,
        items.map(({ rank }) => rank),
        items.map(({ lift }) => lift),
        ceiling,
      )
      const kept = boxes.flatMap((box, at) => {
        const offset = offsets[at]
        return offset === undefined
          ? []
          : [{ ...box, offset, top: box.top + offset, bottom: box.bottom + offset }]
      })
      return kept.some(
        (box, at) =>
          box.left < area.left ||
          box.right > area.right ||
          (box.offset < 0 && box.top < ceiling) ||
          kept.slice(at + 1).some((other) => overlap(box, other)),
      )
    })

    expect(broken.slice(0, 1)).toEqual([])
  })

  it("幅 390 相当の間隔が十分な 3 項目は全部残る", () => {
    const boxes = [50, 150, 250].map((center) => boxAt(center, 30))
    const ranks = barLabelRanks([99.9, 99.91, 99.92], [false, false, false])
    expect(placeSeparated(boxes, ranks)).toEqual([0, 0, 0])
  })

  it("重なる字は、許された段数まで上へずらして残す", () => {
    const boxes = [50, 60, 70].map((center) => boxAt(center, 30))
    expect(placeSeparated(boxes, [0, 1, 2], [2, 2, 2])).toEqual([0, -20, -40])
    expect(placeSeparated(boxes, [0, 1, 2], [2, 1, 1])).toEqual([0, -20, undefined])
  })

  it("上限より上へはずらさない", () => {
    const boxes = [50, 60].map((center) => boxAt(center, 30))
    expect(placeSeparated(boxes, [0, 1], [2, 2], -10)).toEqual([0, undefined])
  })

  it("近すぎて重なる 3 項目は優先度の高いものだけ残る", () => {
    const boxes = [50, 60, 70].map((center) => boxAt(center, 30))
    const ranks = barLabelRanks([1, 3, 2], [false, false, false])
    expect(placeSeparated(boxes, ranks)).toEqual([undefined, 0, undefined])
  })
})

describe("線に掛からない注記の位置", () => {
  const area: TextBox = { left: 0, right: 300, top: 0, bottom: 100 }
  const box = (left: number, top: number): TextBox => ({
    left,
    right: left + 60,
    top,
    bottom: top + 14,
  })
  const level = [{ from: { x: 0, y: 50 }, to: { x: 300, y: 50 } }]

  it("線が通らない最初の候補を返す", () => {
    expect(clearBoxIndex([box(10, 44), box(10, 20), box(10, 70)], area, level)).toBe(1)
  })

  it("斜めの線分は、箱を通る区間があるときだけ重なる", () => {
    const slant = [{ from: { x: 0, y: 0 }, to: { x: 100, y: 100 } }]
    expect(clearBoxIndex([box(30, 40), box(100, 10)], area, slant)).toBe(1)
  })

  it("領域に収まらない候補は飛ばし、残りが無ければ -1", () => {
    expect(clearBoxIndex([box(10, 90), box(280, 20)], area, [])).toBe(-1)
  })
})

describe("truncateToWidth", () => {
  it("113 字の英単語は上限幅に収まる長さで省略記号に終わる", () => {
    const text = "a".repeat(113)
    const cut = truncateToWidth(text, measure, 120)
    expect(measure(cut)).toBeLessThanOrEqual(120)
    expect(cut.endsWith("…")).toBe(true)
    expect(cut.length).toBeGreaterThan(1)
  })

  it("上限に収まる名前はそのまま、空の字は空", () => {
    expect(truncateToWidth("短い名前", measure, 120)).toBe("短い名前")
    expect(truncateToWidth("", measure, 120)).toBe("")
  })
})

describe("minForNegativeLabels", () => {
  const range = { min: -50, max: 50 }
  const roomAt = (min: number): number => ((-12 - min) / (50 - min)) * 197

  it("丸めた範囲で足りないときは、字と間が残る最初の刻みまで下げる", () => {
    const min = minForNegativeLabels(range, 50, -12, 85, 197)
    expect(min).toBe(-100)
    expect(roomAt(min)).toBeGreaterThanOrEqual(91)
    expect(roomAt(min + 50)).toBeLessThan(91)
  })

  it("すでに足りるときは丸めた最小値のまま", () => {
    expect(minForNegativeLabels(range, 50, -12, 40, 197)).toBe(-50)
  })

  it("負の値が無ければそのまま", () => {
    expect(minForNegativeLabels({ min: 0, max: 50 }, 10, 0, 85, 197)).toBe(0)
  })

  it("字と間が軸の実寸以上ならそのまま", () => {
    expect(minForNegativeLabels(range, 50, -12, 191, 197)).toBe(-50)
  })

  it("小数の刻みでも誤差を残さない", () => {
    expect(minForNegativeLabels({ min: -0.3, max: 0.3 }, 0.1, -0.1, 40, 100)).toBe(-0.5)
  })
})

describe("shiftIntoArea", () => {
  const box = (left: number, right: number): TextBox => ({ left, right, top: 0, bottom: 14 })

  it("左へはみ出す箱は左端に合う", () => {
    expect(shiftIntoArea(box(10, 60), 30, 300)).toBe(20)
  })

  it("右へはみ出す箱は右端に合う", () => {
    expect(shiftIntoArea(box(280, 330), 30, 300)).toBe(-30)
  })

  it("収まる箱は動かさない", () => {
    expect(shiftIntoArea(box(100, 150), 30, 300)).toBe(0)
  })

  it("領域より広い箱は左端に合う", () => {
    expect(shiftIntoArea(box(100, 400), 30, 300)).toBe(-70)
  })
})

describe("barEndPadding", () => {
  it("横棒は右に字の幅を取る", () => {
    expect(barEndPadding(true, 20)).toEqual({ left: 0, right: 26, top: 0, bottom: 0 })
    expect(barEndPadding(true, 40)).toEqual({ left: 0, right: 46, top: 0, bottom: 0 })
  })

  it("縦棒は上に字の1行を取る", () => {
    expect(barEndPadding(false, 20)).toEqual({ left: 0, right: 0, top: 22, bottom: 0 })
  })
})

describe("markedRows", () => {
  // 1組は四角の 13 と字の幅、組の間は 10
  it("1行に収まる組は渡した順に並べ、行を全幅の中央へ寄せる", () => {
    expect(markedRows([40, 40], 200)).toEqual([
      { row: 0, left: 42 },
      { row: 0, left: 105 },
    ])
  })

  it("全幅を超える手前で次の行へ折り、行ごとに中央へ寄せる", () => {
    expect(markedRows([40, 40, 40], 120)).toEqual([
      { row: 0, left: 2 },
      { row: 0, left: 65 },
      { row: 1, left: 33.5 },
    ])
  })

  it("全幅より広い組は、その行に1つだけ左端から置く", () => {
    expect(markedRows([200, 40], 120)).toEqual([
      { row: 0, left: 0 },
      { row: 1, left: 33.5 },
    ])
  })
})

describe("arrowPadding", () => {
  it("両側に、矢じり・すき間・数字の幅のはみ出しを取り、左はその外に項目名の列を足す", () => {
    expect(arrowPadding(60, 30)).toEqual({ left: 60 + 12 + 45, right: 45, overhang: 45 })
  })

  it("数字が広いほどはみ出しが増え、項目名の列は数字の幅に食われない", () => {
    expect(arrowPadding(60, 40).overhang).toBeGreaterThan(arrowPadding(60, 30).overhang)
    expect(arrowPadding(60, 40).left - arrowPadding(60, 40).overhang).toBe(60 + 12)
  })
})
