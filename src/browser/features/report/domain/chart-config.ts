// レポートの `chart`・`chartGrid` の塊から組む Chart.js の設定の形と、それを組む関数。

import { sumBy } from "remeda"

import type { ReportChartTone } from "../../../../shared/report/report-block-diagram.ts"
import type { LeafComponent } from "../../../../shared/report/report-block.ts"

export type ChartConfig =
  | ChartBody
  | (ChartBody & { readonly tsukumo: { readonly height: number } })

export type ChartBody = {
  readonly type: string
  readonly data: {
    readonly labels: readonly string[]
    readonly datasets: readonly (
      | { readonly label: string; readonly data: readonly number[] }
      | {
          readonly label: string
          readonly data: readonly (readonly [number, number])[]
          readonly barThickness: number
        }
      | {
          readonly label: string
          readonly data: readonly number[]
          readonly barThickness: number
        }
    )[]
  }
  readonly options:
    | {
        readonly indexAxis: "y"
        readonly scales: HorizontalScales
      }
    | {
        readonly indexAxis: "y"
        readonly scales: HorizontalScales
        readonly plugins: SeriesPlugins
      }
    | PluginOptions
    | VerticalIntegerScale
    | (VerticalIntegerScale & Exclude<PluginOptions, Record<string, never>>)
    | {
        readonly indexAxis: "y"
        readonly scales: { readonly y: { readonly display: false } }
        readonly plugins: DirectLabelPlugins
      }
    | {
        readonly scales: { readonly y: { readonly display: false } }
        readonly plugins: DirectLabelPlugins
      }
    | {
        readonly indexAxis: "y"
        readonly scales: {
          readonly x: {
            readonly stacked: true
            readonly display: false
            readonly min: 0
            readonly max: 100
          }
          readonly y: { readonly stacked: true; readonly display: false }
        }
        readonly plugins: DirectLabelPlugins
      }
}

/** 縦の棒・折れ線の設定のうち、軸に触らない plugin だけの形。 */
type PluginOptions =
  | Record<string, never>
  | { readonly plugins: SeriesPlugins }
  | { readonly plugins: MarksPlugins }
  | { readonly plugins: DirectLabelPlugins }
  | { readonly plugins: DirectLabelPlugins & MarksPlugins }

/** 横向きの棒の軸。項目の軸（`y`）は目盛りを間引かず、値の軸（`x`）は値が整数だけのときに目盛りを整数に限る。 */
type HorizontalScales = {
  readonly y: { readonly ticks: { readonly autoSkip: false } }
  readonly x?: IntegerAxis
}

/** 値が整数だけの縦の棒・折れ線の値の軸。 */
export type VerticalIntegerScale = { readonly scales: { readonly y: IntegerAxis } }

/** Chart.js の既定は整数だけの値にも 0.5 刻みの目盛りを足すので、目盛りを整数に限る。 */
type IntegerAxis = { readonly ticks: { readonly precision: 0 } }

export type SeriesPlugins = {
  readonly "tsukumo-series":
    | { readonly emphasis: readonly number[] }
    | { readonly tones: readonly ReportChartTone[] }
}

export type DirectLabelPlugins = {
  readonly "tsukumo-direct-label": {
    readonly mode: "arrow" | "slope" | "span" | "share" | "values"
    readonly names: readonly string[]
  }
}

/**
 * `series` は `datasets` の位置。ただし share は部分ごとの dataset の位置（`index` は 0）、
 * arrow は1本の浮き棒の前（0）か後（1）の端を指す。
 */
export type ChartMarks = {
  readonly references: readonly { readonly value: number; readonly label: string }[]
  readonly annotations: readonly {
    readonly series: number
    readonly index: number
    readonly text: string
  }[]
}

export type MarksPlugins = { readonly "tsukumo-chart-marks": ChartMarks }

/** 値の軸の目盛りを整数に限る設定。値が整数だけのグラフ（`hasOnlyIntegers`）に添える。 */
const INTEGER_AXIS = { ticks: { precision: 0 } } as const satisfies IntegerAxis

const ARROW_BAR_THICKNESS = 4
const SPAN_BAR_THICKNESS = 12
export const SHARE_BAR_THICKNESS = 36
const CHART_MIN_HEIGHT = 320
const CHART_ROW_HEIGHT = 28
const CHART_FRAME_HEIGHT = 48
/** arrow・span の1項目の帯の高さと、軸・系列名の分の高さ。 */
const PAIR_ROW_HEIGHT = 44
const PAIR_FRAME_HEIGHT = 56
const CHART_GRID_HEIGHT = 220

/**
 * `chart` の塊から Chart.js の設定を組む。色は書かない。`pie` は `series` の先頭だけを描く。
 * `arrow` は前→後を浮き棒1本ずつ、`slope` は項目ごとに前→後の線1本にして、描く側の plugin に系列名を渡す。
 * `span` は項目ごとの始まり〜終わりを矢じりの無い太い浮き棒にする。`share` は先頭の系列を百分率にして、部分ごとに1系列の積み上げ横棒1本にする。
 * どれも項目名・部分の名前は plugin が書くので、縦の軸（`y`）は出さない。
 * `annotation.values` は `plot` 由来の印で、line は線端に系列名と終点の値、pie は項目名と値を plugin に書かせる。
 * line・bar の基準線（`references`）と点の注記（`annotations`）も plugin に描かせる。
 */
export function chartConfigOf(
  block: Extract<LeafComponent, { readonly kind: "chart" }>,
  annotation: { readonly values: boolean } = { values: false },
): ChartConfig {
  if (block.chartKind === "share") {
    const percents = percentagesOf(block.series[0]?.values ?? [])
    return {
      type: "bar",
      data: {
        labels: [""],
        datasets: block.labels.map((label, index) => ({
          label,
          data: [percents[index] ?? 0],
          barThickness: SHARE_BAR_THICKNESS,
        })),
      },
      options: {
        indexAxis: "y",
        scales: {
          x: { stacked: true, display: false, min: 0, max: 100 },
          y: { stacked: true, display: false },
        },
        plugins: {
          "tsukumo-direct-label": { mode: "share", names: [] },
          ...seriesPluginsOf(block).plugins,
          ...marksPluginsOf(block).plugins,
        },
      },
    }
  }
  if (block.chartKind === "arrow" || block.chartKind === "slope" || block.chartKind === "span") {
    const [before, after] = block.series
    const names = [before?.name ?? "", after?.name ?? ""]
    const pairAt = (index: number): readonly [number, number] => [
      before?.values[index] ?? 0,
      after?.values[index] ?? 0,
    ]
    const plugins = {
      "tsukumo-direct-label": { mode: block.chartKind, names },
      ...(block.chartKind === "arrow" ? marksPluginsOf(block).plugins : {}),
    }
    return block.chartKind === "arrow" || block.chartKind === "span"
      ? {
          type: "bar",
          data: {
            labels: [...block.labels],
            datasets: [
              {
                label: names.join(" → "),
                data: block.labels.map((_, index) => pairAt(index)),
                barThickness:
                  block.chartKind === "arrow" ? ARROW_BAR_THICKNESS : SPAN_BAR_THICKNESS,
              },
            ],
          },
          options: { indexAxis: "y", scales: { y: { display: false } }, plugins },
          tsukumo: { height: pairHeightOf(block.labels.length) },
        }
      : {
          type: "line",
          data: {
            labels: names,
            datasets: block.labels.map((label, index) => ({
              label,
              data: [...pairAt(index)],
            })),
          },
          options: { scales: { y: { display: false } }, plugins },
        }
  }
  const series = block.chartKind === "pie" ? block.series.slice(0, 1) : block.series
  const data = {
    labels: [...block.labels],
    datasets: series.map(({ name, values }) => ({ label: name, data: [...values] })),
  }
  const integers = hasOnlyIntegers(block)
  const integerY: VerticalIntegerScale | Record<string, never> = integers
    ? { scales: { y: INTEGER_AXIS } }
    : {}
  if (block.chartKind === "bar" && block.horizontal) {
    return {
      type: block.chartKind,
      data,
      options: {
        indexAxis: "y",
        scales: { y: { ticks: { autoSkip: false } }, ...(integers ? { x: INTEGER_AXIS } : {}) },
        ...seriesAndMarksOf(block),
      },
      tsukumo: { height: horizontalBarHeightOf(block.labels.length) },
    }
  }
  if (block.chartKind === "line") {
    const marks = marksPluginsOf(block)
    if (!annotation.values) {
      return { type: block.chartKind, data, options: { ...marks, ...integerY } }
    }
    const direct = {
      "tsukumo-direct-label": { mode: "values", names: [] },
    } satisfies DirectLabelPlugins
    return {
      type: block.chartKind,
      data,
      options: {
        plugins: "plugins" in marks ? { ...direct, ...marks.plugins } : direct,
        ...integerY,
      },
    }
  }
  if (annotation.values && block.chartKind === "pie") {
    return {
      type: block.chartKind,
      data,
      options: {
        plugins: {
          "tsukumo-direct-label": { mode: "values", names: [] },
          ...seriesPluginsOf(block).plugins,
        },
      },
    }
  }
  return {
    type: block.chartKind,
    data,
    options: {
      ...seriesAndMarksOf(block),
      ...(block.chartKind === "bar" ? integerY : {}),
    },
  }
}

/** `chartGrid` の塊から、図ごとの Chart.js の設定を組む。値の軸の範囲は {@link sharedValueRange} で揃える。 */
export function chartGridConfigsOf(block: ChartGridBlock): readonly ChartGridPanelConfig[] {
  const { min, max, step } = sharedValueRange(block.chartKind, block.panels)
  const y = { min, max, ticks: { stepSize: step } }
  return block.panels.map((panel) => {
    const { type, data } = chartConfigOf({
      kind: "chart",
      title: panel.heading,
      chartKind: block.chartKind,
      labels: block.labels,
      series: panel.series,
      horizontal: false,
      emphasis: [],
      fold: "",
      aside: "",
    })
    const config = {
      type,
      data,
      options: { scales: { y } },
      tsukumo: { height: CHART_GRID_HEIGHT },
    }
    return { heading: panel.heading, config }
  })
}

/** 刻みを 1・2・5 の 10 の冪倍に丸める。 */
export function niceStep(raw: number): number {
  const exponent = 10 ** Math.floor(Math.log10(raw))
  const fraction = raw / exponent
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10
  return nice * exponent
}

type ChartGridBlock = Extract<LeafComponent, { readonly kind: "chartGrid" }>

type ChartValueRange = { readonly min: number; readonly max: number; readonly step: number }

/** 格子の図1つの設定。値の軸（`y`）の範囲と目盛りの刻みは格子で共通。 */
type ChartGridPanelConfig = {
  readonly heading: string
  readonly config: Omit<ChartBody, "options"> & {
    readonly options: {
      readonly scales: {
        readonly y: {
          readonly min: number
          readonly max: number
          readonly ticks: { readonly stepSize: number }
        }
      }
    }
    readonly tsukumo: { readonly height: number }
  }
}

const CHART_GRID_TICK_COUNT = 5
const CHART_LINE_PADDING_RATE = 0.08
const CHART_GRID_NEGATIVE_LABEL_RATE = 0.12

/** 刻みの掛け算で出る 0.30000000000000004 のような端数を落とす。 */
export function roundedTick(value: number): number {
  return Number(value.toPrecision(12))
}

function horizontalBarHeightOf(rows: number): number {
  return Math.max(CHART_MIN_HEIGHT, rows * CHART_ROW_HEIGHT + CHART_FRAME_HEIGHT)
}

/** arrow・span の高さ。項目が少なければ項目数に合わせて詰め、多ければ横棒と同じ高さで頭打ちにする。 */
function pairHeightOf(rows: number): number {
  return Math.min(rows * PAIR_ROW_HEIGHT + PAIR_FRAME_HEIGHT, horizontalBarHeightOf(rows))
}

function hasOnlyIntegers(block: Extract<LeafComponent, { readonly kind: "chart" }>): boolean {
  return block.series.every(({ values }) => values.every(Number.isInteger))
}

/** 各値を（負を0に丸めた）合計に対する百分率にする。合計が0なら全部0。 */
function percentagesOf(values: readonly number[]): number[] {
  const total = sumBy(values, (value) => Math.max(0, value))
  return values.map((value) => (total > 0 ? (Math.max(0, value) / total) * 100 : 0))
}

/** 基準線と点の注記を、描く側の plugin に渡す。注記の系列は `series` の位置に直し、名指しの外れた注記は描かない。 */
function marksPluginsOf(
  block: Extract<LeafComponent, { readonly kind: "chart" }>,
): { readonly plugins: MarksPlugins } | Record<string, never> {
  const references = block.references ?? []
  const annotations = (block.annotations ?? []).flatMap(({ label, index, text }) => {
    const series = block.series.findIndex(({ name }) => name === label)
    if (series < 0 || index >= block.labels.length) {
      return []
    }
    switch (block.chartKind) {
      case "share":
        return series === 0 ? [{ series: index, index: 0, text }] : []
      default:
        return [{ series, index, text }]
    }
  })
  return references.length === 0 && annotations.length === 0
    ? {}
    : { plugins: { "tsukumo-chart-marks": { references: [...references], annotations } } }
}

/**
 * `emphasis` の項目を、`labels` の何番目かの並びにして描く側の plugin に渡す。
 * 効くのは bar・pie・share だけで、`emphasis` が空ならなにも足さない。
 * share と bar に `tones` があれば、`emphasis` の代わりに部分ごとの色の語を渡す。
 */
function seriesPluginsOf(
  block: Extract<LeafComponent, { readonly kind: "chart" }>,
): { readonly plugins: SeriesPlugins } | Record<string, never> {
  if ((block.chartKind === "share" || block.chartKind === "bar") && block.tones !== undefined) {
    return { plugins: { "tsukumo-series": { tones: [...block.tones] } } }
  }
  const emphasized = ["bar", "pie", "share"].includes(block.chartKind) && block.emphasis.length > 0
  return emphasized
    ? {
        plugins: {
          "tsukumo-series": {
            emphasis: block.labels.flatMap((label, index) =>
              block.emphasis.includes(label) ? [index] : [],
            ),
          },
        },
      }
    : {}
}

function seriesAndMarksOf(
  block: Extract<LeafComponent, { readonly kind: "chart" }>,
): { readonly plugins: SeriesPlugins & Partial<MarksPlugins> } | Record<string, never> {
  const plugins = { ...seriesPluginsOf(block).plugins, ...marksPluginsOf(block).plugins }
  return Object.keys(plugins).length === 0 ? {} : { plugins }
}

/**
 * 格子の全部の図の値から、値の軸の範囲を1つに決める。
 * `bar` は 0 を含め、`line` は最小〜最大に幅の 8% の余白を足す。どちらも目盛りの刻みの倍数へ外側に丸め、幅を 0 にしない。
 */
function sharedValueRange(
  chartKind: ChartGridBlock["chartKind"],
  panels: ChartGridBlock["panels"],
): ChartValueRange {
  const values = panels.flatMap((panel) => panel.series.flatMap((series) => series.values))
  if (values.length === 0) {
    return { min: 0, max: 1, step: 1 }
  }
  const low = Math.min(...values)
  const high = Math.max(...values)
  const [from, to] =
    chartKind === "bar"
      ? [Math.min(0, low) - negativeLabelRoom(low, high), Math.max(0, high)]
      : paddedRange(low, high, CHART_LINE_PADDING_RATE)
  const width = to - from === 0 ? Math.max(Math.abs(to), 1) : to - from
  const step = niceStep(width / CHART_GRID_TICK_COUNT)
  const min = roundedTick(Math.floor(from / step) * step)
  const max = roundedTick(Math.ceil(to / step) * step)
  return { min, max: max > min ? max : roundedTick(min + step), step }
}

// 格子の棒は負の値の字を棒の端の下に書く。字の分（描く領域に対する割合の見込み）を最小値の外へ空ける。
function negativeLabelRoom(low: number, high: number): number {
  return low < 0 ? (Math.max(0, high) - low) * CHART_GRID_NEGATIVE_LABEL_RATE : 0
}

function paddedRange(low: number, high: number, rate: number): readonly [number, number] {
  const padding = high === low ? Math.max(Math.abs(high), 1) * rate : (high - low) * rate
  return [low - padding, high + padding]
}
