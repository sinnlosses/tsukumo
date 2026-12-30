// レポートの `chart`・`chartGrid` の塊から組む Chart.js の設定の形と、それを組む関数。

import { round, sumBy } from "remeda"

import type { ReportChartTone } from "../../../../shared/report/report-block-diagram.ts"
import type { LeafComponent } from "../../../../shared/report/report-block.ts"
import { niceStep, roundedTick } from "../../../../shared/utils/nice-step.ts"
import {
  SHARE_BAR_THICKNESS,
  SHARE_ROW_BAR_THICKNESS,
  shareHeightOf,
} from "./chart-share-height.ts"
import { areTimeLabels } from "./chart-time-label.ts"

/** `tsukumo` は入れ物の高さと、縦棒の字が収まらない幅で横棒に替えるときの設定。どちらも Chart.js には渡さない。 */
export type ChartConfig =
  | ChartBody
  | (ChartBody & {
      readonly tsukumo: { readonly height: number; readonly horizontal?: HorizontalBar }
    })

/** 同じ値を横棒で描くときの、縦棒と違う分。 */
type HorizontalBar = { readonly options: ChartBody["options"]; readonly height: number }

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
    | ({
        readonly indexAxis: "y"
        readonly scales: HorizontalScales
        readonly datasets: BarSizing
      } & PluginOptions)
    | (Partial<VerticalIntegerScale> & { readonly datasets?: BarSizing } & PluginOptions)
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

type PluginOptions = {
  readonly plugins?: Partial<
    DirectLabelPlugins & SeriesPlugins & MarksPlugins & AxisTitlePlugins & EstimatedPlugins
  >
}

/** 棒の太さの上限（px）と、1項目の中で棒が使う割合（省くと Chart.js の既定）。 */
type BarSizing = {
  readonly bar: { readonly maxBarThickness: number; readonly categoryPercentage?: number }
}

/** 横向きの棒の軸。項目の軸（`y`）は目盛りを間引かず、値の軸（`x`）は目盛りの数字を回さず（回すと棒の高さが減る）、値が整数だけのときに目盛りを整数に限る。 */
type HorizontalScales = {
  readonly y: { readonly ticks: { readonly autoSkip: false } }
  readonly x: { readonly ticks: { readonly maxRotation: 0; readonly precision?: 0 } }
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
    readonly mode: "arrow" | "slope" | "span" | "share" | "values" | "funnel"
    readonly names: readonly string[]
  }
}

/**
 * `series` は `datasets` の位置。ただし share は部分ごとの dataset の位置（`index` は行の位置）、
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

/** `points` は見込みの項目の、`labels` の位置。 */
type EstimatedPlugins = { readonly "tsukumo-estimated": { readonly points: readonly number[] } }

type AxisTitlePlugins = { readonly "tsukumo-axis-title": { readonly text: string } }

/** 値の軸の目盛りを整数に限る設定。値が整数だけのグラフ（`hasOnlyIntegers`）に添える。 */
const INTEGER_AXIS = { ticks: { precision: 0 } } as const satisfies IntegerAxis

const ARROW_BAR_THICKNESS = 4
const SPAN_BAR_THICKNESS = 12
const VERTICAL_BAR_HEIGHT = 280
const VERTICAL_BAR_MAX_THICKNESS = 40
/** 横棒の、目盛りの数字と図の内側の余白の分の高さ。 */
const HORIZONTAL_BAR_FRAME_HEIGHT = 40
/** 横棒の1項目の高さ。系列が1つのとき・それに注記があるとき（棒の下の字が次の棒に重ならない高さ）・系列が2つ以上のときの1系列分。 */
const SINGLE_BAR_ROW_HEIGHT = 32
const ANNOTATED_BAR_ROW_HEIGHT = 40
const GROUPED_BAR_HEIGHT = 25
const SINGLE_BAR_MAX_THICKNESS = 20
const GROUPED_BAR_MAX_THICKNESS = 16
const GROUPED_BAR_CATEGORY_PERCENTAGE = 0.86
/** arrow・span の1項目の帯の高さと、軸・系列名の分の高さ。 */
const PAIR_ROW_HEIGHT = 44
const PAIR_FRAME_HEIGHT = 56
/** arrow・span の高さの頭打ち（下限の高さと、それを超える項目数での1項目の高さ・外枠の高さ）。 */
const PAIR_LIMIT_MIN_HEIGHT = 320
const PAIR_LIMIT_ROW_HEIGHT = 28
const PAIR_LIMIT_FRAME_HEIGHT = 48
const CHART_GRID_HEIGHT = 220

/**
 * `chart` の塊から Chart.js の設定を組む。色は書かない。`pie` は `series` の先頭だけを描く。
 * `arrow` は前→後を浮き棒1本ずつ、`slope` は項目ごとに前→後の線1本にして、描く側の plugin に系列名を渡す。
 * `span` は項目ごとの始まり〜終わりを矢じりの無い太い浮き棒にする。`share` は系列1つを百分率の1行にし、部分ごとに1系列の積み上げ横棒にする。
 * どれも項目名・部分の名前は plugin が書くので、縦の軸（`y`）は出さない。
 * `annotation.values` は `plot` 由来の印で、line は線端に終点の値も plugin に書かせる。
 * line・bar の基準線（`references`）と点の注記（`annotations`）、系列が1つのときの値の軸の題も plugin に描かせる。
 * `funnel` は `series` の先頭を系列が1つの横棒と同じ形で描き、前の段からの率の列を plugin に描かせる。
 */
export function chartConfigOf(
  block: Extract<LeafComponent, { readonly kind: "chart" }>,
  annotation: { readonly values: boolean } = { values: false },
): ChartConfig {
  if (block.chartKind === "share") {
    const isRows = block.series.length >= 2
    const rows = block.series.map(({ values }) => percentagesOf(values))
    return {
      type: "bar",
      data: {
        labels: isRows ? block.series.map(({ name }) => name) : [""],
        datasets: block.labels.map((label, index) => ({
          label,
          // 棒に書かない割合は札と読み上げの字だけで読むので、長い小数を残さない
          data: rows.map((percents) =>
            isRows ? round(percents[index] ?? 0, 3) : (percents[index] ?? 0),
          ),
          barThickness: isRows ? SHARE_ROW_BAR_THICKNESS : SHARE_BAR_THICKNESS,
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
      tsukumo: { height: shareHeightOf(block.series.length) },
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
  const isFunnel = block.chartKind === "funnel"
  const series = block.chartKind === "pie" || isFunnel ? block.series.slice(0, 1) : block.series
  const data = {
    labels: [...block.labels],
    datasets: series.map(({ name, values }) => ({ label: name, data: [...values] })),
  }
  const integers = hasOnlyIntegers(block)
  const integerY: Partial<VerticalIntegerScale> = integers ? { scales: { y: INTEGER_AXIS } } : {}
  const plugins = pluginsOf(block, annotation.values)
  if (isFunnel || block.chartKind === "bar") {
    const horizontal = horizontalBarOf(block.labels.length, series.length, integers, plugins)
    if (isFunnel || block.horizontal) {
      return {
        type: "bar",
        data,
        options: horizontal.options,
        tsukumo: { height: horizontal.height },
      }
    }
    return {
      type: "bar",
      data,
      options: {
        ...plugins,
        ...integerY,
        datasets: barSizingOf(series.length, VERTICAL_BAR_MAX_THICKNESS),
      },
      tsukumo: {
        height: VERTICAL_BAR_HEIGHT,
        // 日付と時刻の並びは、狭くても時間が左から右へ流れる向きを保つ
        ...(areTimeLabels(block.labels) ? {} : { horizontal }),
      },
    }
  }
  return {
    type: block.chartKind,
    data,
    options: { ...plugins, ...(block.chartKind === "pie" ? {} : integerY) },
  }
}

/**
 * `chartGrid` の塊から、図ごとの Chart.js の設定を組む。値の軸の範囲は {@link sharedValueRange} で揃え、
 * 値の字の小数の桁をそろえるために全部の図の値を渡す。
 */
export function chartGridConfigsOf(block: ChartGridBlock): readonly ChartGridPanelConfig[] {
  const { min, max, step } = sharedValueRange(block.chartKind, block.panels)
  const y = { min, max, ticks: { stepSize: step } }
  const values = block.panels.flatMap((panel) => panel.series.flatMap((series) => series.values))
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
      options: { scales: { y }, plugins: { "tsukumo-value-scope": { values } } },
      tsukumo: { height: CHART_GRID_HEIGHT },
    }
    return { heading: panel.heading, config }
  })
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
      readonly plugins: ValueScopePlugins
    }
    readonly tsukumo: { readonly height: number }
  }
}

type ValueScopePlugins = { readonly "tsukumo-value-scope": { readonly values: readonly number[] } }

const CHART_GRID_TICK_COUNT = 5
const CHART_LINE_PADDING_RATE = 0.08
const CHART_GRID_NEGATIVE_LABEL_RATE = 0.12

/** 横棒の1項目の高さ（項目名が1行のとき）。注記の分は、系列が1つのときだけ広げる。 */
export function horizontalBarRowHeightOf(seriesCount: number, annotated: boolean): number {
  if (seriesCount >= 2) {
    return seriesCount * GROUPED_BAR_HEIGHT
  }
  return annotated ? ANNOTATED_BAR_ROW_HEIGHT : SINGLE_BAR_ROW_HEIGHT
}

/** 横棒の入れ物の高さ。量の名前・基準線の名前・凡例の高さは含まない。 */
export function horizontalBarHeightOf(rows: number, rowHeight: number): number {
  return rows * rowHeight + HORIZONTAL_BAR_FRAME_HEIGHT
}

function horizontalBarOf(
  rows: number,
  seriesCount: number,
  integers: boolean,
  plugins: PluginOptions,
): HorizontalBar {
  const annotations = plugins.plugins?.["tsukumo-chart-marks"]?.annotations ?? []
  return {
    options: {
      indexAxis: "y",
      scales: {
        y: { ticks: { autoSkip: false } },
        x: { ticks: { maxRotation: 0, ...(integers ? INTEGER_AXIS.ticks : {}) } },
      },
      datasets: barSizingOf(
        seriesCount,
        seriesCount >= 2 ? GROUPED_BAR_MAX_THICKNESS : SINGLE_BAR_MAX_THICKNESS,
      ),
      ...plugins,
    },
    height: horizontalBarHeightOf(
      rows,
      horizontalBarRowHeightOf(seriesCount, annotations.length > 0),
    ),
  }
}

function barSizingOf(seriesCount: number, maxBarThickness: number): BarSizing {
  return {
    bar: {
      maxBarThickness,
      ...(seriesCount >= 2 ? { categoryPercentage: GROUPED_BAR_CATEGORY_PERCENTAGE } : {}),
    },
  }
}

/** arrow・span の高さ。項目が少なければ項目数に合わせて詰め、多ければ1項目を低くして頭打ちにする。 */
function pairHeightOf(rows: number): number {
  return Math.min(
    rows * PAIR_ROW_HEIGHT + PAIR_FRAME_HEIGHT,
    Math.max(PAIR_LIMIT_MIN_HEIGHT, rows * PAIR_LIMIT_ROW_HEIGHT + PAIR_LIMIT_FRAME_HEIGHT),
  )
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
        return [{ series: index, index: series, text }]
      default:
        return [{ series, index, text }]
    }
  })
  return references.length === 0 && annotations.length === 0
    ? {}
    : { plugins: { "tsukumo-chart-marks": { references: [...references], annotations } } }
}

/**
 * `emphasis` の名前を、`labels`（line は `series`）の何番目かの並びにして描く側の plugin に渡す。
 * 効くのは bar・pie・share・funnel と、系列を名指した line だけで、当たる名前が無ければなにも足さない。
 * share と bar に `tones` があれば、`emphasis` の代わりに部分ごとの色の語を渡す。
 */
function seriesPluginsOf(
  block: Extract<LeafComponent, { readonly kind: "chart" }>,
): { readonly plugins: SeriesPlugins } | Record<string, never> {
  if ((block.chartKind === "share" || block.chartKind === "bar") && block.tones !== undefined) {
    return { plugins: { "tsukumo-series": { tones: [...block.tones] } } }
  }
  const emphasis = emphasizableNamesOf(block).flatMap((name, index) =>
    block.emphasis.includes(name) ? [index] : [],
  )
  return emphasis.length === 0 ? {} : { plugins: { "tsukumo-series": { emphasis } } }
}

/** 強調で塗り分ける単位の名前の並び。塗り分けない種類は空。 */
function emphasizableNamesOf(
  block: Extract<LeafComponent, { readonly kind: "chart" }>,
): readonly string[] {
  switch (block.chartKind) {
    case "bar":
    case "pie":
    case "share":
    case "funnel":
      return block.labels
    case "line":
      return block.series.map(({ name }) => name)
    default:
      return []
  }
}

/** 題は系列名をそのまま使う。系列が2つ以上なら量の名前を1つに決められず、`pie` は値の軸を持たないので渡さない。`funnel` は先頭の系列だけを描くので、いつも渡す。 */
function axisTitlePluginsOf(
  block: Extract<LeafComponent, { readonly kind: "chart" }>,
): { readonly plugins: AxisTitlePlugins } | Record<string, never> {
  const [only, ...others] = block.series
  const titled =
    (block.chartKind === "funnel" ||
      ((block.chartKind === "bar" || block.chartKind === "line") && others.length === 0)) &&
    only !== undefined &&
    only.name !== ""
  return titled ? { plugins: { "tsukumo-axis-title": { text: only.name } } } : {}
}

/** 見込みの項目を描き分けるのは bar と line だけ。当たる項目が無ければなにも足さない。 */
function estimatedPluginsOf(
  block: Extract<LeafComponent, { readonly kind: "chart" }>,
): { readonly plugins: EstimatedPlugins } | Record<string, never> {
  const { estimated = [] } = block
  const points = block.labels.flatMap((label, index) => (estimated.includes(label) ? [index] : []))
  return points.length > 0 && (block.chartKind === "bar" || block.chartKind === "line")
    ? { plugins: { "tsukumo-estimated": { points } } }
    : {}
}

function pluginsOf(
  block: Extract<LeafComponent, { readonly kind: "chart" }>,
  withValues: boolean,
): PluginOptions {
  const plugins: PluginOptions["plugins"] = {
    ...(withValues && block.chartKind === "line"
      ? { "tsukumo-direct-label": { mode: "values", names: [] } }
      : {}),
    ...(block.chartKind === "funnel"
      ? { "tsukumo-direct-label": { mode: "funnel", names: [] } }
      : {}),
    ...seriesPluginsOf(block).plugins,
    ...marksPluginsOf(block).plugins,
    ...axisTitlePluginsOf(block).plugins,
    ...estimatedPluginsOf(block).plugins,
  }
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
