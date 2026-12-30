import { describe, expect, it } from "vitest"

import {
  chartConfigOf,
  chartGridConfigsOf,
} from "../../../../../src/browser/features/report/domain/chart-config.ts"
import type { LeafComponent } from "../../../../../src/shared/report/report-block.ts"

type ChartBlock = Extract<LeafComponent, { readonly kind: "chart" }>

describe("chartConfigOf", () => {
  const labels = ["架空A", "架空B"]
  const one = [{ name: "架空系列", values: [1, 2] }]
  const two = [
    { name: "架空系列1", values: [1, 2] },
    { name: "架空系列2", values: [3, 4] },
  ]
  const pair = [
    { name: "架空の前", values: [1, 2] },
    { name: "架空の後", values: [3, 0] },
  ]
  const integerScale = { scales: { y: { ticks: { precision: 0 } } } }
  const sizing = (maxBarThickness: number) => ({ datasets: { bar: { maxBarThickness } } })
  const title = { "tsukumo-axis-title": { text: "架空系列" } }
  const horizontalOptions = (integerTicks: { readonly precision?: 0 }) => ({
    indexAxis: "y",
    scales: {
      y: { ticks: { autoSkip: false } },
      x: { ticks: { maxRotation: 0, ...integerTicks } },
    },
    ...sizing(20),
    plugins: title,
  })
  const direct = (mode: "arrow" | "slope" | "span") => ({
    "tsukumo-direct-label": { mode, names: ["架空の前", "架空の後"] },
  })
  const shareOptions = {
    indexAxis: "y",
    scales: {
      x: { stacked: true, display: false, min: 0, max: 100 },
      y: { stacked: true, display: false },
    },
    plugins: { "tsukumo-direct-label": { mode: "share", names: [] } },
  }
  const chartOf = (
    chartKind: ChartBlock["chartKind"],
    series: ChartBlock["series"],
    horizontal: boolean,
    chartLabels: readonly string[] = labels,
    emphasis: readonly string[] = [],
  ): ChartBlock => ({
    kind: "chart",
    title: "",
    chartKind,
    labels: chartLabels,
    series,
    horizontal,
    emphasis,
    fold: "",
    aside: "",
  })

  it.each([
    [
      "bar の値が整数だけなら目盛りも整数に限る",
      "bar",
      one,
      false,
      {
        type: "bar",
        data: { labels, datasets: [{ label: "架空系列", data: [1, 2] }] },
        options: { plugins: title, ...integerScale, ...sizing(40) },
        tsukumo: {
          height: 280,
          horizontal: { options: horizontalOptions({ precision: 0 }), height: 104 },
        },
      },
    ],
    [
      "bar の値に小数があれば目盛りは既定のまま",
      "bar",
      [{ name: "架空系列", values: [0.5, 2] }],
      false,
      {
        type: "bar",
        data: { labels, datasets: [{ label: "架空系列", data: [0.5, 2] }] },
        options: { plugins: title, ...sizing(40) },
        tsukumo: { height: 280, horizontal: { options: horizontalOptions({}), height: 104 } },
      },
    ],
    [
      "bar の horizontal は indexAxis を y にし、目盛りを間引かず高さを添える",
      "bar",
      one,
      true,
      {
        type: "bar",
        data: { labels, datasets: [{ label: "架空系列", data: [1, 2] }] },
        options: horizontalOptions({ precision: 0 }),
        tsukumo: { height: 104 },
      },
    ],
    [
      "line の horizontal は軸を変えない",
      "line",
      one,
      true,
      {
        type: "line",
        data: { labels, datasets: [{ label: "架空系列", data: [1, 2] }] },
        options: { plugins: title, ...integerScale },
      },
    ],
    [
      "line は系列ごとに1本",
      "line",
      two,
      false,
      {
        type: "line",
        data: {
          labels,
          datasets: [
            { label: "架空系列1", data: [1, 2] },
            { label: "架空系列2", data: [3, 4] },
          ],
        },
        options: integerScale,
      },
    ],
    [
      "pie は先頭の系列だけを使う",
      "pie",
      two,
      false,
      {
        type: "pie",
        data: { labels, datasets: [{ label: "架空系列1", data: [1, 2] }] },
        options: {},
      },
    ],
    [
      "arrow は項目ごとの前→後を浮き棒にして系列名を plugin に渡す",
      "arrow",
      pair,
      false,
      {
        type: "bar",
        data: {
          labels,
          datasets: [
            {
              label: "架空の前 → 架空の後",
              data: [
                [1, 3],
                [2, 0],
              ],
              barThickness: 4,
            },
          ],
        },
        options: {
          indexAxis: "y",
          scales: { y: { display: false } },
          plugins: direct("arrow"),
        },
        tsukumo: { height: 144 },
      },
    ],
    [
      "slope は項目ごとの線にして系列名を plugin に渡す",
      "slope",
      pair,
      false,
      {
        type: "line",
        data: {
          labels: ["架空の前", "架空の後"],
          datasets: [
            { label: "架空A", data: [1, 3] },
            { label: "架空B", data: [2, 0] },
          ],
        },
        options: { scales: { y: { display: false } }, plugins: direct("slope") },
      },
    ],
    [
      "span は項目ごとの始まり〜終わりを太い浮き棒にして系列名を plugin に渡す",
      "span",
      pair,
      false,
      {
        type: "bar",
        data: {
          labels,
          datasets: [
            {
              label: "架空の前 → 架空の後",
              data: [
                [1, 3],
                [2, 0],
              ],
              barThickness: 12,
            },
          ],
        },
        options: {
          indexAxis: "y",
          scales: { y: { display: false } },
          plugins: direct("span"),
        },
        tsukumo: { height: 144 },
      },
    ],
    [
      "系列が2つの share は系列名を行にし、行ごとの合計で百分率にする",
      "share",
      [
        { name: "架空の前", values: [1, 3] },
        { name: "架空の後", values: [2, 1] },
      ],
      false,
      {
        type: "bar",
        data: {
          labels: ["架空の前", "架空の後"],
          datasets: [
            { label: "架空A", data: [25, 66.667], barThickness: 28 },
            { label: "架空B", data: [75, 33.333], barThickness: 28 },
          ],
        },
        options: shareOptions,
        tsukumo: { height: 149 },
      },
    ],
    [
      "系列が1つの share は名前の無い1行の百分率にして部分ごとの系列にする",
      "share",
      [{ name: "架空系列", values: [1, 3] }],
      false,
      {
        type: "bar",
        data: {
          labels: [""],
          datasets: [
            { label: "架空A", data: [25], barThickness: 36 },
            { label: "架空B", data: [75], barThickness: 36 },
          ],
        },
        options: shareOptions,
        tsukumo: { height: 86 },
      },
    ],
    [
      "share は合計が0なら全部0%、負は0として数える",
      "share",
      [{ name: "架空系列", values: [0, -2] }],
      false,
      {
        type: "bar",
        data: {
          labels: [""],
          datasets: [
            { label: "架空A", data: [0], barThickness: 36 },
            { label: "架空B", data: [0], barThickness: 36 },
          ],
        },
        options: shareOptions,
        tsukumo: { height: 86 },
      },
    ],
  ] as const)("%s", (_, chartKind, series, horizontal, config) => {
    expect(JSON.stringify(chartConfigOf(chartOf(chartKind, series, horizontal)))).toBe(
      JSON.stringify(config),
    )
  })

  const horizontalOf = (count: number, seriesCount: number): ChartBlock => {
    const names = Array.from({ length: count }, (_, index) => `架空${String(index)}`)
    const series = Array.from({ length: seriesCount }, (_, index) => ({
      name: `架空系列${String(index)}`,
      values: names.map(() => 1),
    }))
    return chartOf("bar", series, true, names)
  }

  it.each([
    [1, 1, 72, { maxBarThickness: 20 }],
    [5, 1, 200, { maxBarThickness: 20 }],
    [9, 2, 490, { maxBarThickness: 16, categoryPercentage: 0.86 }],
    [4, 4, 440, { maxBarThickness: 16, categoryPercentage: 0.86 }],
  ])(
    "横棒 %i 項目×%i 系列の高さは %i px で、棒の太さに上限を付ける",
    (count, seriesCount, height, bar) => {
      const config = chartConfigOf(horizontalOf(count, seriesCount))

      expect(config).toHaveProperty("tsukumo.height", height)
      expect(config).toHaveProperty("options.datasets", { bar })
    },
  )

  it("注記のある横棒は、系列が1つのときだけ1項目を高くする。描かれない注記では変えない", () => {
    const heightOf = (seriesCount: number, label: string): unknown =>
      chartConfigOf({
        ...horizontalOf(5, seriesCount),
        annotations: [{ label, index: 1, text: "架空の注記" }],
      })

    expect(heightOf(1, "架空系列0")).toHaveProperty("tsukumo.height", 240)
    expect(heightOf(2, "架空系列0")).toHaveProperty("tsukumo.height", 290)
    expect(heightOf(1, "どこにも無い名前")).toHaveProperty("tsukumo.height", 200)
  })

  it("項目が日付の縦棒は、横棒に替える設定を持たない", () => {
    const dates = chartConfigOf(chartOf("bar", one, false, ["12/22", "12/23"]))

    expect(dates).toHaveProperty("tsukumo", { height: 280 })

    const weekdays = chartConfigOf(chartOf("bar", one, false, ["月", "火"]))

    expect(weekdays).toHaveProperty("tsukumo", { height: 280 })
  })

  it("系列が2つの縦棒は高さを変えず、棒が使う割合を広げる", () => {
    const config = chartConfigOf(chartOf("bar", two, false))

    expect(config).toHaveProperty("tsukumo.height", 280)
    expect(config).toHaveProperty("options.datasets", {
      bar: { maxBarThickness: 40, categoryPercentage: 0.86 },
    })
  })

  it("bar 以外の設定と ChartGrid の図には、棒の太さの上限を入れない", () => {
    const others = (["share", "arrow", "span", "slope", "line", "pie"] as const).map((kind) =>
      chartConfigOf(chartOf(kind, pair, true)),
    )
    const grid = chartGridConfigsOf({
      kind: "chartGrid",
      title: "",
      chartKind: "bar",
      labels,
      panels: [{ heading: "架空の図", series: two }],
      fold: "",
      aside: "",
    })

    expect(JSON.stringify([others, grid])).not.toMatch(/maxBarThickness|categoryPercentage/)
    expect(grid[0]?.config.tsukumo.height).toBe(220)
  })

  it.each([
    [1, 100],
    [6, 320],
    [20, 608],
  ])("arrow の項目 %i 件の高さは %i px（項目が増えると頭打ち）", (count, height) => {
    const names = Array.from({ length: count }, (_, index) => `架空${String(index)}`)
    const series = [
      { name: "架空の前", values: names.map(() => 1) },
      { name: "架空の後", values: names.map(() => 2) },
    ]

    expect(chartConfigOf(chartOf("arrow", series, false, names))).toHaveProperty(
      "tsukumo.height",
      height,
    )
  })

  it.each([
    ["bar", false],
    ["bar", true],
    ["pie", false],
    ["share", false],
    ["arrow", false],
    ["line", false],
  ] as const)(
    "emphasis は %s（横棒 %s）で labels の何番目かにして plugin へ渡す",
    (chartKind, horizontal) => {
      const effective = chartKind === "bar" || chartKind === "pie" || chartKind === "share"
      const config = chartConfigOf(
        chartOf(
          chartKind,
          [
            { name: "架空1", values: [1, 2, 3] },
            { name: "架空2", values: [1, 2, 3] },
          ],
          horizontal,
          ["架空A", "架空B", "架空C"],
          ["架空B"],
        ),
      )

      expect(JSON.stringify(config).includes('"tsukumo-series":{"emphasis":[1]}')).toBe(effective)
    },
  )

  it("funnel は先頭の系列を、系列が1つの横棒と同じ形・高さに率の列の印を足して描く", () => {
    const stages = ["架空A", "架空B", "架空C"]
    const series = [
      { name: "残った人数（人）", values: [90, 60, 20] },
      { name: "描かない系列", values: [1, 1, 1] },
    ]
    const bar = chartConfigOf(chartOf("bar", series.slice(0, 1), true, stages, ["架空C"]))

    const funnel = chartConfigOf(chartOf("funnel", series, false, stages, ["架空C"]))

    expect(funnel).toEqual({
      ...bar,
      options: {
        ...bar.options,
        plugins: {
          ...bar.options.plugins,
          "tsukumo-direct-label": { mode: "funnel", names: [] },
        },
      },
    })
    expect(funnel).toMatchObject({
      options: {
        indexAxis: "y",
        plugins: {
          "tsukumo-series": { emphasis: [2] },
          "tsukumo-axis-title": { text: "残った人数（人）" },
        },
      },
      tsukumo: { height: 136 },
    })
  })

  it("line の emphasis は系列名を series の何番目かにして plugin へ渡す", () => {
    const series = ["架空1", "架空2", "架空3"].map((name) => ({ name, values: [1, 2] }))
    const config = chartConfigOf(chartOf("line", series, false, labels, ["架空2"]))

    expect(config.options.plugins).toEqual({ "tsukumo-series": { emphasis: [1] } })
  })

  it("share の tones は labels の順の色の語として plugin へ渡し、bar の tones も同じ形で渡す", () => {
    const toned = (chartKind: ChartBlock["chartKind"]): ChartBlock => ({
      ...chartOf(chartKind, [{ name: "架空系列", values: [1, 2, 3] }], false, [
        "架空A",
        "架空B",
        "架空C",
      ]),
      tones: ["none", "info", "ok"],
    })

    expect(JSON.stringify(chartConfigOf(toned("share")))).toContain(
      '"tsukumo-series":{"tones":["none","info","ok"]}',
    )
    expect(JSON.stringify(chartConfigOf(toned("bar")))).toContain(
      '"tsukumo-series":{"tones":["none","info","ok"]}',
    )
  })

  it.each([
    ["bar", false, true],
    ["bar", true, true],
    ["line", false, true],
    ["pie", false, false],
    ["share", false, false],
    ["span", false, false],
  ] as const)(
    "estimated は %s（横棒 %s）で labels の何番目かにして plugin へ渡す: %s",
    (chartKind, horizontal, effective) => {
      const config = chartConfigOf({
        ...chartOf(chartKind, two, horizontal),
        estimated: ["架空B", "どこにも無い名前"],
      })

      expect(JSON.stringify(config).includes('"tsukumo-estimated":{"points":[1]}')).toBe(effective)
    },
  )

  it("当たる項目の無い estimated は、書かないときと同じ設定になる", () => {
    const block = chartOf("bar", one, false)

    expect(chartConfigOf({ ...block, estimated: [] })).toEqual(chartConfigOf(block))
  })

  it.each(["line", "pie", "slope"] as const)("%s には高さを添えない", (chartKind) => {
    expect(chartConfigOf(chartOf(chartKind, pair, true))).not.toHaveProperty("tsukumo")
  })

  describe("値の軸の題", () => {
    it.each([
      ["縦棒", "bar", false, false],
      ["横棒", "bar", true, false],
      ["line", "line", false, false],
      ["値の印のある line", "line", false, true],
    ] as const)(
      "系列が1つの%sは系列名を題にして plugin へ渡す",
      (_, chartKind, horizontal, values) => {
        const config = chartConfigOf(chartOf(chartKind, one, horizontal), { values })
        expect(config).toHaveProperty(["options", "plugins", "tsukumo-axis-title"], {
          text: "架空系列",
        })
      },
    )

    it.each([
      ["pie", "pie", one, false],
      ["share", "share", one, false],
      ["系列が2つの縦棒", "bar", two, false],
      ["系列が2つの横棒", "bar", two, true],
      ["系列が2つの line", "line", two, false],
      ["arrow", "arrow", pair, false],
      ["slope", "slope", pair, false],
      ["span", "span", pair, false],
      ["系列名が空の縦棒", "bar", [{ name: "", values: [1, 2] }], false],
    ] as const)("%sには題を渡さない", (_, chartKind, series, horizontal) => {
      const config = chartConfigOf(chartOf(chartKind, series, horizontal))
      expect(JSON.stringify(config)).not.toContain("tsukumo-axis-title")
    })
  })

  describe("line の基準線と点の注記", () => {
    const reference = { value: 1.5, label: "架空の目標" }
    const marked: ChartBlock = {
      ...chartOf("line", two, false),
      references: [reference],
      annotations: [
        { label: "架空系列2", index: 1, text: "架空の注記" },
        { label: "架空系列3", index: 0, text: "系列名の外れ" },
        { label: "架空系列1", index: 2, text: "位置の外れ" },
      ],
    }
    const marks = {
      "tsukumo-chart-marks": {
        references: [reference],
        annotations: [{ series: 1, index: 1, text: "架空の注記" }],
      },
    }

    it("系列名を datasets の位置に直して plugin に渡し、名指しの外れた注記は落とす", () => {
      expect(chartConfigOf(marked).options).toEqual({ plugins: marks, ...integerScale })
    })

    it("plot 由来の値の印と並べて渡す", () => {
      expect(chartConfigOf(marked, { values: true }).options).toEqual({
        plugins: { "tsukumo-direct-label": { mode: "values", names: [] }, ...marks },
        ...integerScale,
      })
    })

    it("基準線も注記も題も無ければ plugin を足さない", () => {
      expect(chartConfigOf(chartOf("line", two, false)).options).toEqual(integerScale)
    })

    const marksOf = (block: ChartBlock) => {
      return JSON.parse(JSON.stringify(chartConfigOf(block).options)).plugins["tsukumo-chart-marks"]
    }

    it.each([false, true])("bar（horizontal: %s）の注記は line と同じ位置に写す", (horizontal) => {
      const block = {
        ...chartOf("bar", two, horizontal),
        annotations: [{ label: "架空系列2", index: 1, text: "架空の注記" }],
      }
      expect(marksOf(block)).toEqual({
        references: [],
        annotations: [{ series: 1, index: 1, text: "架空の注記" }],
      })
    })

    it.each([false, true])("bar（horizontal: %s）の基準線は plugin に渡る", (horizontal) => {
      const block = { ...chartOf("bar", two, horizontal), references: [reference] }
      expect(marksOf(block)).toEqual({ references: [reference], annotations: [] })
    })

    it("share の注記は部分の位置を datasets の位置に、行の位置を項目の位置に写す", () => {
      const annotations = [
        { label: "架空の前", index: 1, text: "架空の注記" },
        { label: "架空の後", index: 0, text: "架空の注記2" },
      ]
      expect(marksOf({ ...chartOf("share", pair, true), annotations })).toEqual({
        references: [],
        annotations: [
          { series: 1, index: 0, text: "架空の注記" },
          { series: 0, index: 1, text: "架空の注記2" },
        ],
      })
    })

    it("arrow の注記は前か後の端に写す", () => {
      const annotations = [{ label: "架空の前", index: 1, text: "架空の注記" }]
      expect(marksOf({ ...chartOf("arrow", pair, true), annotations })).toEqual({
        references: [],
        annotations: [{ series: 0, index: 1, text: "架空の注記" }],
      })
      const afterEnd = [{ label: "架空の後", index: 1, text: "架空の注記" }]
      expect(marksOf({ ...chartOf("arrow", pair, true), annotations: afterEnd })).toEqual({
        references: [],
        annotations: [{ series: 1, index: 1, text: "架空の注記" }],
      })
    })
  })
})

describe("chartGrid の値の軸", () => {
  type GridKind = "bar" | "line"
  const gridOf = (chartKind: GridKind, valuesList: readonly (readonly number[])[]) =>
    ({
      kind: "chartGrid",
      title: "",
      chartKind,
      labels: ["架空1", "架空2", "架空3"],
      panels: valuesList.map((values, index) => ({
        heading: `架空の図${String(index)}`,
        series: [{ name: "架空系列", values }],
      })),
      fold: "",
      aside: "",
    }) as const
  const allValues = (valuesList: readonly (readonly number[])[]) => valuesList.flat()
  const rangeOf = (chartKind: GridKind, valuesList: readonly (readonly number[])[]) => {
    const [first] = chartGridConfigsOf(gridOf(chartKind, valuesList))
    return first?.config.options.scales.y ?? { min: Number.NaN, max: Number.NaN }
  }

  it("どの図の範囲も同じで、全部の図の値を含む", () => {
    const valuesList = [
      [3, 1, 2],
      [40, 35, 50],
      [12, 18, 9],
    ]
    for (const chartKind of ["bar", "line"] as const) {
      const configs = chartGridConfigsOf(gridOf(chartKind, valuesList))
      const ranges = configs.map((panel) => panel.config.options.scales.y)
      expect(new Set(ranges.map((range) => JSON.stringify(range))).size).toBe(1)
      const [range] = ranges
      expect(range?.min).toBeLessThanOrEqual(Math.min(...allValues(valuesList)))
      expect(range?.max).toBeGreaterThanOrEqual(Math.max(...allValues(valuesList)))
      expect(configs.map((panel) => panel.heading)).toEqual(["架空の図0", "架空の図1", "架空の図2"])
    }
  })

  it.each(["bar", "line"] as const)("系列が1つの %s でも値の軸の題を渡さない", (chartKind) => {
    expect(JSON.stringify(chartGridConfigsOf(gridOf(chartKind, [[1, 2, 3]])))).not.toContain(
      "tsukumo-axis-title",
    )
  })

  it("目盛りの刻みを範囲から決めて渡し、0〜10 なら線は6本になる", () => {
    expect(rangeOf("bar", [[0, 4, 10]])).toEqual({ min: 0, max: 10, ticks: { stepSize: 2 } })
  })

  it("bar は 0 を含み、line は最小値の手前から始まる", () => {
    const valuesList = [
      [40, 45, 50],
      [42, 48, 55],
    ]
    expect(rangeOf("bar", valuesList).min).toBe(0)
    const line = rangeOf("line", valuesList)
    expect(line.min).toBeGreaterThan(0)
    expect(line.min).toBeLessThan(40)
    expect(line.max).toBeGreaterThan(55)
  })

  it("全部の値が同じでも、全部が 0 でも幅は 0 にならない", () => {
    for (const chartKind of ["bar", "line"] as const) {
      for (const value of [7, 0]) {
        const range = rangeOf(chartKind, [[value, value, value]])
        expect(range.max).toBeGreaterThan(range.min)
        expect(range.min).toBeLessThanOrEqual(value)
        expect(range.max).toBeGreaterThanOrEqual(value)
      }
    }
  })
})
