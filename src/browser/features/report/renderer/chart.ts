// Chart.js（同梱のライブラリ）を読む口と、配色を入れる口。
// tsukumo 自身のサーバから配り、グラフが実際に要るときだけ `<script>` で読み込む（束ねには入れない）。
// 描く config は読み手が持つ。
// 配色は Chart.js の大域の既定値と系列の色の並びに入る。`themeChart` と `new Chart` は同じ同期の区間で続け、区間の外に別の明暗の既定値を残さない。

import { omit } from "remeda"
import { z } from "zod"

import {
  REPORT_CHART_TONES,
  type ReportChartTone,
} from "../../../../shared/report/report-block-diagram.ts"
import { REPORT_EXPORT_LIGHT_TOKEN_VALUES } from "../../../../shared/report/report-export-token.ts"
import { vendorAssetPath } from "../../../../shared/view-server/vendor-asset.ts"
import type { ExportChartImage } from "../report-export-copy.ts"
import { directLabelPlugin } from "./chart-direct-label.ts"
import {
  estimatedBarStyle,
  estimatedLineStyle,
  estimatedPointsOf,
  estimatedTooltipLine,
  hatchFill,
} from "./chart-estimated.ts"
import { stageRateTooltipLine } from "./chart-funnel.ts"
import {
  colorsForDataset,
  emphasisColorsForDataset,
  pairedPaletteOf,
  tonedColorsForDataset,
  type ChartPalette,
  type EmphasisAxis,
} from "./chart-palette.ts"
import { resolveColor, resolveColorMix, resolveHexDimmed } from "./theme-color.ts"
import { loadVendorScript } from "./vendor-script.ts"

const CHART_SRC = vendorAssetPath("chart.umd.min.js")

const MAX_BAR_THICKNESS = 56
const BAR_RADIUS = 3
const MUTED_BAR_PERCENT = 26
/** share と pie の灰の部分の濃さ（`--ink` を混ぜる割合）。 */
const MUTED_PART_PERCENTS = [MUTED_BAR_PERCENT, 46, 66] as const
const DIMMED_SERIES_LIGHTNESS = 0.7

const seriesOptionsSchema = z.object({
  plugins: z.object({
    "tsukumo-series": z.union([
      z.object({ emphasis: z.array(z.number()) }),
      z.object({ tones: z.array(z.enum(REPORT_CHART_TONES)) }),
    ]),
    "tsukumo-direct-label": z.object({ mode: z.string() }).optional(),
  }),
})

/** 系列が項目や部分で、系列名の比べに意味が無い種類。 */
const seriesAsItemsSchema = z.object({
  plugins: z.object({
    "tsukumo-direct-label": z.object({ mode: z.enum(["slope", "share"]) }),
  }),
})

/** plugin が値の字を目盛りや図の幅から置く種類。棒の今の位置を追わない。 */
const valuesAtDestinationSchema = z.object({
  plugins: z.object({
    "tsukumo-direct-label": z.object({ mode: z.enum(["arrow", "span", "share"]) }),
  }),
})

type SeriesColoring =
  | {
      readonly kind: "emphasis"
      readonly positions: readonly number[]
      readonly axis: EmphasisAxis
    }
  | {
      readonly kind: "tones"
      readonly tones: readonly ReportChartTone[]
      readonly axis: EmphasisAxis
    }

const SERIES_PROPERTIES = [
  "--chart-series-1",
  "--chart-series-2",
  "--chart-series-3",
  "--chart-series-4",
  "--chart-series-5",
  "--chart-series-6",
] as const satisfies readonly string[]

let latestPalette: ChartPalette | undefined

const OFF_SCREEN = "-99999px"

/**
 * Chart.js を読み込む。解決したあとは `Chart` がグローバルに居るので、読み手は `themeChart` のあとそのまま `new Chart(canvas, config)` を書ける。
 */
export function loadChart(): Promise<void> {
  return loadVendorScript(CHART_SRC)
}

/**
 * 既定値と系列の色を `element` の色のトークンで入れる。読み込み済みが前提。
 * `element` は色のトークンを解決するためだけに使う（描く先とは限らない）。
 */
export function themeChart(element: HTMLElement): void {
  // Chart.js の既定は明るい背景向けで、目盛りの文字も目盛り線もこの配色では読めない。
  // 色は書かずにトークンの実効値を読んで渡す。
  //
  // 線は `defaults.borderColor` ではなく目盛りの側（`defaults.scale`）へ書く。
  // chart.js 4.5.0 以降の colors プラグインは「`defaults.borderColor` か `defaults.backgroundColor` が既定から動いていたら色を配らない」。
  // `borderColor` へ書くと系列の色が付かないまま（`undefined`）になり、棒も線も透明で描かれる（4.4.1 と 4.5.1 を並べて実測）。
  // 補助線は値を読む軸（linear）だけに引く。項目の軸（category）は線を引かない。
  Chart.defaults.color = resolveColor(element, "--ink-soft")
  Chart.defaults.scale.grid.color = resolveColor(element, "--rule-quiet")
  Chart.defaults.scale.border.color = resolveColor(element, "--rule")
  Chart.defaults.scale.ticks.color = resolveColor(element, "--ink-quiet")
  Chart.defaults.plugins.legend.display = false
  Chart.defaults.set("plugins.tooltip.callbacks", {
    afterTitle: estimatedTooltipLine,
    afterLabel: stageRateTooltipLine,
  })
  Chart.defaults.scale.grid.display = false
  Chart.defaults.set("scales.linear", { grid: { display: true } })
  Chart.defaults.set("datasets.bar", {
    maxBarThickness: MAX_BAR_THICKNESS,
    borderRadius: BAR_RADIUS,
  })
  // アスペクト比を保つ既定だと、pie は入れ物の全幅を高さにも使おうとして縦に伸びすぎる。
  // `.chart-block` の高さ（CSS）に合わせるだけにする。
  Chart.defaults.maintainAspectRatio = false

  // 系列の色は内蔵の colors プラグイン（明度がばらつく固定の並び）に任せず、自前のプラグインが配る。
  const palette = {
    series: SERIES_PROPERTIES.map((property) => resolveColor(element, property)),
    other: resolveColor(element, "--chart-series-other"),
    dimmedSeries: SERIES_PROPERTIES.map((property) =>
      resolveHexDimmed(element, property, DIMMED_SERIES_LIGHTNESS),
    ),
    dimmedOther: resolveHexDimmed(element, "--chart-series-other", DIMMED_SERIES_LIGHTNESS),
    muted: resolveColorMix(element, "--ink", MUTED_BAR_PERCENT),
    dimmedMuted: resolveColorMix(element, "--ink", MUTED_BAR_PERCENT * DIMMED_SERIES_LIGHTNESS),
    mutedParts: MUTED_PART_PERCENTS.map((percent) => resolveColorMix(element, "--ink", percent)),
    states: {
      ok: resolveColor(element, "--state-ok"),
      warn: resolveColor(element, "--state-warn"),
      ng: resolveColor(element, "--state-ng"),
      info: resolveColor(element, "--state-info"),
    },
  } satisfies ChartPalette
  Chart.defaults.plugins.colors.enabled = false
  registerSeriesPlugin(palette)
}

/**
 * `element` の中に見えない入れ物を置き、そこで Chart を描いて画にする。読み込み済みが前提。
 * 明るい側は入れ物にだけ明るい側のトークンを当てる。`devicePixelRatio` を渡すと、その密度で描く（無ければ画面の密度）。
 * 描き終えたら `element` のトークンで配色を入れ直す（画面の Chart が次に描き直すときの既定値を戻す）。
 */
export function paintChartImage(
  element: HTMLElement,
  config: unknown,
  size: {
    readonly width: number
    readonly height: number
    readonly light: boolean
    readonly devicePixelRatio?: number
  },
): ExportChartImage {
  const host = element.ownerDocument.createElement("div")
  host.setAttribute("aria-hidden", "true")
  Object.assign(host.style, {
    position: "absolute",
    left: OFF_SCREEN,
    top: "0",
    width: `${String(size.width)}px`,
    height: `${String(size.height)}px`,
    visibility: "hidden",
    pointerEvents: "none",
  })
  if (size.light) {
    host.style.colorScheme = "light"
    for (const [name, value] of REPORT_EXPORT_LIGHT_TOKEN_VALUES) {
      host.style.setProperty(name, value)
    }
  }
  const canvas = element.ownerDocument.createElement("canvas")
  canvas.width = size.width
  canvas.height = size.height
  host.append(canvas)
  element.append(host)
  try {
    themeChart(canvas)
    const chart = new Chart(canvas, withoutMotion(config, size.devicePixelRatio))
    try {
      return { source: canvas.toDataURL("image/png"), width: size.width, height: size.height }
    } finally {
      chart.destroy()
    }
  } finally {
    host.remove()
    themeChart(element)
  }
}

/**
 * 画面の図に渡す config。動きを減らすときと、値の字を行き先に置く種類（棒だけが伸びると字が先に着く）のときは動きを外す。
 * `tsukumo` は入れ物の高さで Chart.js には渡さない。
 */
export function screenConfig(config: unknown, reducedMotion: boolean): unknown {
  const drawn: Record<string, unknown> = isRecord(config) ? omit(config, ["tsukumo"]) : {}
  const { options } = drawn
  if (!reducedMotion && !valuesAtDestinationSchema.safeParse(options).success) {
    return drawn
  }
  return { ...drawn, options: { ...(isRecord(options) ? options : {}), animation: false } }
}

/**
 * 固定の大きさで、動かさずに1回で描き切る（描いた直後の画が途中にならない）。`tsukumo` は入れ物の高さで Chart.js には渡さない。
 */
function withoutMotion(config: unknown, devicePixelRatio?: number): unknown {
  const { options, ...rest }: Record<string, unknown> = isRecord(config)
    ? omit(config, ["tsukumo"])
    : {}
  return {
    ...rest,
    options: {
      ...(isRecord(options) ? options : {}),
      animation: false,
      responsive: false,
      ...(devicePixelRatio === undefined ? {} : { devicePixelRatio }),
    },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

// プラグインは1度だけ登録し、色の並びはその都度読み直した最新の値で配る。
function registerSeriesPlugin(palette: ChartPalette): void {
  const first = latestPalette === undefined
  latestPalette = palette
  if (!first) {
    return
  }
  Chart.register(directLabelPlugin)
  Chart.register({
    id: "tsukumo-series",
    beforeUpdate: (chart) => {
      if (latestPalette === undefined) {
        return
      }
      const current = latestPalette
      const coloring = seriesColoringOf(chart.config.options, chart.config.type)
      const estimated = estimatedPointsOf(chart.config.options)
      const datasets = chart.config.data?.datasets ?? []
      const seriesPalette = seriesAsItemsSchema.safeParse(chart.config.options).success
        ? current
        : pairedPaletteOf(
            current,
            datasets.map(({ label }) => label ?? ""),
          )
      datasets.forEach((dataset, index) => {
        const colors =
          coloring === undefined
            ? colorsForDataset(dataset, chart.config.type ?? "", index, seriesPalette)
            : coloring.kind === "tones"
              ? tonedColorsForDataset(dataset, index, current, coloring)
              : emphasisColorsForDataset(
                  dataset,
                  index,
                  coloring.axis === "point" ? seriesPalette : current,
                  { ...coloring, seriesCount: datasets.length },
                )
        if (colors === undefined) {
          return
        }
        Object.assign(dataset, colors)
        if (estimated.length > 0) {
          Object.assign(
            dataset,
            chart.config.type === "line"
              ? estimatedLineStyle(estimated)
              : estimatedBarStyle(colors, dataset.data?.length ?? 0, estimated, hatchFill),
          )
        }
      })
    },
  })
}

function seriesColoringOf(options: unknown, chartType?: string): SeriesColoring | undefined {
  const parsed = seriesOptionsSchema.safeParse(options)
  if (!parsed.success) {
    return undefined
  }
  const { plugins } = parsed.data
  const series = plugins["tsukumo-series"]
  const axis =
    plugins["tsukumo-direct-label"]?.mode === "share" ? "series" : emphasisAxisOf(chartType)
  return "tones" in series
    ? { kind: "tones", tones: series.tones, axis }
    : { kind: "emphasis", positions: series.emphasis, axis }
}

function emphasisAxisOf(chartType?: string): EmphasisAxis {
  switch (chartType) {
    case "pie":
      return "slice"
    case "line":
      return "line"
    default:
      return "point"
  }
}
