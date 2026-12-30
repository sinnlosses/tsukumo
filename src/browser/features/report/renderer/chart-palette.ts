// グラフの系列・データ点に配る色を決める。色の並びは呼び出し側が読んで渡す。

import type { ReportChartTone } from "../../../../shared/report/report-block-diagram.ts"
import { isBeforeOf, isDivisionPair } from "../domain/before-after-pair.ts"

export type ChartPalette = {
  readonly series: readonly string[]
  readonly other: string
  /** `series` と同じ並びで、各系列色の明るさだけを落とした色。 */
  readonly dimmedSeries: readonly string[]
  readonly dimmedOther: string
  readonly muted: string
  /** 前後の対の前の系列で、強調しない項目に使う、`muted` より薄い灰。 */
  readonly dimmedMuted: string
  /** 色を持たない部分が隣り合っても見分けるための、`muted` から順に濃くした灰の並び（share と pie の部分が使う）。 */
  readonly mutedParts: readonly string[]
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
 * 系列名が前後の対の2つなら、前の系列を `muted`、後の系列を先頭の系列色にしたパレットを返す。
 * 対でないか、区分の名前（午前・午後など）の2つなら `palette` のまま。
 */
export function pairedPaletteOf(palette: ChartPalette, names: readonly string[]): ChartPalette {
  const [first, second] = names
  if (
    first === undefined ||
    second === undefined ||
    names.length !== 2 ||
    isDivisionPair(first, second)
  ) {
    return palette
  }
  const before = [palette.muted, palette.dimmedMuted] as const
  const after = [
    palette.series[0] ?? palette.other,
    palette.dimmedSeries[0] ?? palette.dimmedOther,
  ] as const
  const pair = isBeforeOf(first, second)
    ? [before, after]
    : isBeforeOf(second, first)
      ? [after, before]
      : undefined
  return pair === undefined
    ? palette
    : {
        ...palette,
        series: pair.map(([color]) => color),
        dimmedSeries: pair.map(([, dimmed]) => dimmed),
      }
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

/** 強調する位置が、データ点（bar）・円の部分（pie）・系列（share は部分ごとに1系列）・折れ線（line の系列）のどの添字か。 */
export type EmphasisAxis = "point" | "slice" | "series" | "line"

/**
 * 強調する項目だけ先頭の系列色、ほかは `muted` にする。色を持つ系列は `undefined`。
 * 系列が2つ以上の bar（`point` で `seriesCount` が2以上）は系列を色相で分けたまま、強調する項目を系列 `index` の色、ほかを同じ系列の暗い色にする。
 * share（`series`）と pie（`slice`）の `muted` の部分は、前にある `muted` の部分の数で `mutedParts` の濃さを変える。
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
  const isMuted = (position: number): boolean => !emphasis.positions.includes(position)
  const restAt = (position: number): string => {
    if (perSeries) {
      return palette.dimmedSeries[index] ?? palette.dimmedOther
    }
    if (emphasis.axis === "point" || emphasis.axis === "line") {
      return palette.muted
    }
    return emphasis.axis === "slice"
      ? mutedSliceColor(palette, dataset.data ?? [], position, isMuted)
      : mutedPartColor(palette, position, isMuted)
  }
  return colorsByAxis(dataset, index, emphasis.axis, (position) =>
    isMuted(position) ? restAt(position) : emphasized,
  )
}

/**
 * `axis` が series なら系列 `index`（share の部分）、point ならデータ点（bar の項目）を、`tones` の同じ位置の状態の色にする。
 * `none` と語の無い位置は `muted`（share の部分は、前にある `none` の部分の数で `mutedParts` の濃さを変える）。
 * 色を持つ系列は `undefined`。
 */
export function tonedColorsForDataset(
  dataset: DatasetShape,
  index: number,
  palette: ChartPalette,
  toning: { readonly tones: readonly ReportChartTone[]; readonly axis: EmphasisAxis },
): DatasetColors | undefined {
  const toneAt = (position: number): ReportChartTone => toning.tones[position] ?? "none"
  const muted =
    toning.axis === "series"
      ? mutedPartColor(palette, index, (position) => toneAt(position) === "none")
      : palette.muted
  return colorsByAxis(dataset, index, toning.axis, (position) => {
    const tone = toneAt(position)
    return tone === "none" ? muted : palette.states[tone]
  })
}

/** 部分 `index` の灰。前にある灰の部分（`isMuted`）の数で濃さを選び、使い切ったら先頭へ戻る。 */
function mutedPartColor(
  palette: ChartPalette,
  index: number,
  isMuted: (position: number) => boolean,
): string {
  const before = Array.from({ length: index }, (_, position) => position).filter(isMuted).length
  return palette.mutedParts[before % palette.mutedParts.length] ?? palette.muted
}

/**
 * pie の部分 `index` の灰。値が 0 の部分は円に現れないので数えない。
 * 円は末尾と先頭も隣り合うので、末尾の灰が先頭の灰と同じ濃さになるときは2番目の濃さにする。
 */
function mutedSliceColor(
  palette: ChartPalette,
  data: readonly unknown[],
  index: number,
  isMuted: (position: number) => boolean,
): string {
  const isDrawn = (position: number): boolean => data[position] !== 0
  const isDrawnMuted = (position: number): boolean => isDrawn(position) && isMuted(position)
  const color = mutedPartColor(palette, index, isDrawnMuted)
  const drawn = data.map((_, position) => position).filter(isDrawn)
  const first = drawn[0]
  const meetsFirst =
    first !== undefined &&
    first !== index &&
    index === drawn.at(-1) &&
    isMuted(first) &&
    color === mutedPartColor(palette, first, isDrawnMuted)
  return meetsFirst ? (palette.mutedParts[1] ?? palette.muted) : color
}

/** 位置から色を返す関数を、axis が series・line なら系列 `index` に1色、point・slice ならデータ点ごとに配る。色を持つ系列は `undefined`。 */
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
    axis === "series" || axis === "line"
      ? colorAt(index)
      : (dataset.data ?? []).map((_, position) => colorAt(position))
  return { backgroundColor: colors, borderColor: colors }
}
