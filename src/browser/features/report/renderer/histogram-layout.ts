// ヒストグラムの入力から、階級の棒の位置（横は 0〜1 の割合、縦は画素）と、中央値と範囲の字を決める。

import type { HistogramSpec } from "../../../../shared/report/plot-histogram.ts"
import { niceStep, roundedTick } from "../../../../shared/utils/nice-step.ts"
import {
  anchorOf,
  axisOf,
  positionOf,
  valueText,
  type AxisName,
  type GaugeAnchor,
  type GaugeAxis,
} from "./gauge-layout.ts"

/** 上から件数の軸の名前・中央値の字の 2 行を空ける。 */
const PLOT_TOP = 48
const PLOT_HEIGHT = 110
const COUNT_NAME_Y = 12
const AXIS_TEXT_GAP = 18
const NAME_GAP = 18
const NOTE_GAP = 18

/** 隣り合う棒のあいだに空ける割合。 */
const BAR_GAP = 0.004

/** 階級が 1 つで幅が 0 のとき棒に与える幅の割合。 */
const SINGLE_BAR_WIDTH = 0.2

/** 件数の目盛りの区切りと、境目の字の数の目安。 */
const TICK_DIVISIONS = 4

type CountTick = {
  readonly key: string
  readonly y: number
  readonly text: string
}

type BoundaryTick = {
  readonly key: string
  readonly at: number
  /** 間引いた境目は空で、目盛りの線だけを描く。 */
  readonly text: string
}

type HistogramBar = {
  readonly key: string
  readonly at: number
  readonly width: number
  readonly top: number
  readonly height: number
}

type HistogramLayout = {
  readonly title: string
  readonly height: number
  readonly plotBottom: number
  readonly minAt: number
  readonly maxAt: number
  readonly bars: readonly HistogramBar[]
  readonly medianAt: number
  readonly medianText: string
  readonly medianAnchor: GaugeAnchor
  readonly axisTextY: number
  readonly countTicks: readonly CountTick[]
  readonly boundaryTicks: readonly BoundaryTick[]
  readonly countName: AxisName
  readonly valueName: AxisName
  readonly noteY: number
  readonly noteText: string
}

export function histogramLayoutOf(spec: HistogramSpec): HistogramLayout {
  // 階級の端は値の範囲の外側の切りのよい値なので、軸は階級の端まで取る
  const axis = axisOf(
    spec.bins.flatMap((bin) => [bin.from, bin.to]),
    false,
  )
  const tallest = Math.max(...spec.bins.map((bin) => bin.count), 1)
  const plotBottom = PLOT_TOP + PLOT_HEIGHT
  const step = Math.max(1, niceStep(tallest / TICK_DIVISIONS))
  const top = Math.ceil(tallest / step) * step
  const heightOf = (count: number): number => (count / top) * PLOT_HEIGHT
  const bars = spec.bins.map((bin, index) => {
    const from = positionOf(axis, bin.from)
    const to = positionOf(axis, bin.to)
    const single = spec.bins.length === 1 && to - from === 0
    const height = heightOf(bin.count)
    return {
      key: `bar-${String(index)}`,
      at: single ? positionOf(axis, (axis.min + axis.max) / 2) - SINGLE_BAR_WIDTH / 2 : from,
      width: single ? SINGLE_BAR_WIDTH : Math.max(0, to - from - BAR_GAP),
      top: plotBottom - height,
      height,
    }
  })
  const medianAt = positionOf(axis, spec.median)
  const axisTextY = plotBottom + AXIS_TEXT_GAP
  const valueNameY = axisTextY + NAME_GAP
  const noteY = valueNameY + NOTE_GAP
  return {
    title: spec.title,
    height: noteY + 6,
    plotBottom,
    minAt: positionOf(axis, axis.min),
    maxAt: positionOf(axis, axis.max),
    bars,
    medianAt,
    medianText: `中央値 ${valueText(spec.median)}`,
    medianAnchor: anchorOf(medianAt),
    axisTextY,
    countTicks: Array.from({ length: top / step + 1 }, (_, index) => {
      const count = roundedTick(index * step)
      return {
        key: `count-${String(index)}`,
        y: plotBottom - heightOf(count),
        text: String(count),
      }
    }),
    boundaryTicks: boundaryTicksOf(spec, axis),
    countName: {
      text: "件数",
      at: positionOf(axis, axis.min),
      y: COUNT_NAME_Y,
      anchor: "start",
    },
    valueName: { text: spec.unit, at: positionOf(axis, axis.max), y: valueNameY, anchor: "end" },
    noteY,
    noteText: `範囲 ${valueText(spec.min)}〜${valueText(spec.max)} ・ 最多の階級 ${String(tallest)} 件`,
  }
}

/** 階級の境目ごとの目盛り。字は数階級おきと最後だけで、最後に近すぎる字は省く。 */
function boundaryTicksOf(spec: HistogramSpec, axis: GaugeAxis): readonly BoundaryTick[] {
  const boundaries = [...spec.bins.map((bin) => bin.from), ...spec.bins.slice(-1).map((b) => b.to)]
  // 幅が 0 の階級は両端が同じ値なので、棒の中心に1つだけ置く
  if (spec.min === spec.max) {
    const at = positionOf(axis, (axis.min + axis.max) / 2)
    return [{ key: "boundary-0", at, text: valueText(spec.min) }]
  }
  const every = Math.ceil(spec.bins.length / TICK_DIVISIONS)
  const last = boundaries.length - 1
  return boundaries.map((boundary, index) => {
    const labelled = index === last || (index % every === 0 && last - index >= every)
    return {
      key: `boundary-${String(index)}`,
      at: positionOf(axis, boundary),
      text: labelled ? valueText(boundary) : "",
    }
  })
}
