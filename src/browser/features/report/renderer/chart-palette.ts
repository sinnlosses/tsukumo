// グラフの系列・データ点に配る色を決める。色の並びは呼び出し側が読んで渡す。

import type { ReportChartTone } from "../../../../shared/report/report-block-diagram.ts"

export type ChartPalette = {
  readonly series: readonly string[]
  readonly other: string
  /** `series` と同じ並びで、各系列色の明るさだけを落とした色。 */
  readonly dimmedSeries: readonly string[]
  readonly dimmedOther: string
  readonly muted: string
  readonly states: Readonly<Record<Exclude<ReportChartTone, "none">, string>>
}

type DatasetColors = {
  readonly backgroundColor: string | readonly string[]
  readonly borderColor: string | readonly string[]
}

type DatasetShape = {
  readonly type?: string
  readonly data?: readonly unknown[]
  readonly backgroundColor?: unknown
  readonly borderColor?: unknown
}

/**
 * 系列 `index` に配る色。色を持つ系列は `undefined`（書き手の指定を上書きしない）。
 * 円は系列の色ではなくデータ点ごとに配る。パレットを使い切ったら `other`。
 */
export function colorsForDataset(
  dataset: DatasetShape,
  chartType: string,
  index: number,
  palette: ChartPalette,
): DatasetColors | undefined {
  if (dataset.backgroundColor !== undefined || dataset.borderColor !== undefined) {
    return undefined
  }
  const colorAt = (position: number): string => palette.series[position] ?? palette.other
  const type = dataset.type ?? chartType
  if (type === "pie" || type === "doughnut") {
    const colors = (dataset.data ?? []).map((_, position) => colorAt(position))
    return { backgroundColor: colors, borderColor: colors }
  }
  return { backgroundColor: colorAt(index), borderColor: colorAt(index) }
}

/** 強調する位置が、データ点（bar・pie）か系列（share は部分ごとに1系列）のどちらの添字か。 */
export type EmphasisAxis = "point" | "series"

/**
 * 強調する項目だけ先頭の系列色、ほかは `muted` にする。色を持つ系列は `undefined`。
 * 系列が2つ以上の bar（`point` で `seriesCount` が2以上）は系列を色相で分けたまま、強調する項目を系列 `index` の色、ほかを同じ系列の暗い色にする。
 * 強調が無いときは {@link colorsForDataset} を使う。
 */
export function emphasisColorsForDataset(
  dataset: DatasetShape,
  index: number,
  palette: ChartPalette,
  emphasis: {
    readonly positions: readonly number[]
    readonly axis: EmphasisAxis
    readonly seriesCount: number
  },
): DatasetColors | undefined {
  const perSeries = emphasis.axis === "point" && emphasis.seriesCount >= 2
  const emphasized = perSeries
    ? (palette.series[index] ?? palette.other)
    : (palette.series[0] ?? palette.other)
  const rest = perSeries ? (palette.dimmedSeries[index] ?? palette.dimmedOther) : palette.muted
  return colorsByAxis(dataset, index, emphasis.axis, (position) =>
    emphasis.positions.includes(position) ? emphasized : rest,
  )
}

/**
 * `axis` が series なら系列 `index`（share の部分）、point ならデータ点（bar の項目）を、`tones` の同じ位置の状態の色にする。
 * `none` と語の無い位置は `muted`。
 * 色を持つ系列は `undefined`。
 */
export function tonedColorsForDataset(
  dataset: DatasetShape,
  index: number,
  palette: ChartPalette,
  toning: { readonly tones: readonly ReportChartTone[]; readonly axis: EmphasisAxis },
): DatasetColors | undefined {
  return colorsByAxis(dataset, index, toning.axis, (position) => {
    const tone = toning.tones[position] ?? "none"
    return tone === "none" ? palette.muted : palette.states[tone]
  })
}

/** 位置から色を返す関数を、axis が series なら系列 `index` に1色、point ならデータ点ごとに配る。色を持つ系列は `undefined`。 */
function colorsByAxis(
  dataset: DatasetShape,
  index: number,
  axis: EmphasisAxis,
  colorAt: (position: number) => string,
): DatasetColors | undefined {
  if (dataset.backgroundColor !== undefined || dataset.borderColor !== undefined) {
    return undefined
  }
  const colors =
    axis === "series"
      ? colorAt(index)
      : (dataset.data ?? []).map((_, position) => colorAt(position))
  return { backgroundColor: colors, borderColor: colors }
}
