// 計測値の分布の入力から、軸の範囲と目盛り・点の積み・中央値と目標の線とラベルの段を決める。
// 横は 0〜1 の割合、縦は画素で返す。描く部品は計算せずに写す。

import { sortBy } from "remeda"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import { quantileOf } from "../../../../shared/report/plot-quantile.ts"
import { niceStep, roundedTick } from "../report-diagram-markdown.ts"
import { anchorOf, type GaugeAxis, positionOf } from "./gauge-layout.ts"

type SamplesPart = Extract<A2uiReportComponent, { readonly component: "Samples" }>

/** 目盛りの数の目安。刻みは軸の幅をこれで割った値を 1・2・5 の 10 の冪倍に丸めて決める。 */
const TICK_TARGET = 5

const DOT_RADIUS = 5

/** 点が重ならない最小の間隔（軸の割合）。幅 390 の画の器（346px）で点の直径 10px に当たる。 */
const DOT_SPAN = (DOT_RADIUS * 2) / 346

/** 軸から一番下の段の点の中心までの高さ。 */
const DOT_LIFT = 10

const STACK_GAP = 13

/** 軸から一番上の点の上端までの高さの上限。超える段の数では段の間隔を詰める。 */
const STACK_MAX = 130

/** 点の積みに少なくとも取る高さ（3 段分）。 */
const STACK_MIN = DOT_LIFT + DOT_RADIUS + 2 * STACK_GAP

const LABEL_TOP = 2
const LABEL_ROW = 18
const LABEL_BASELINE = 10
const LABEL_GAP = 4
const TICK_LENGTH = 5
const TICK_TEXT_GAP = 20
const AXIS_NAME_GAP = 38
const BOTTOM_GAP = 6

type LineKind = "median" | "target"

type LineMark = {
  readonly kind: LineKind
  readonly at: number
  readonly text: string
}

type LineAnchor = "start" | "end"

type PlacedMark = LineMark & {
  readonly row: number
  readonly anchor: LineAnchor
}

export type SamplesLine = LineMark & {
  /** 線の上端の y。自分のラベルの段の上端で、上の段に下の段の線は入らない。 */
  readonly top: number
  readonly labelY: number
  /** `start` は線の右へ、`end` は線の左へ字を伸ばす。 */
  readonly anchor: LineAnchor
}

type SamplesLayout = {
  readonly height: number
  /** 軸の y。 */
  readonly baseline: number
  readonly minAt: number
  readonly maxAt: number
  readonly ticks: readonly { readonly key: string; readonly at: number; readonly text: string }[]
  /** 目盛りの短い線の下端の y。 */
  readonly tickBottom: number
  readonly tickTextY: number
  readonly axisName: string
  /** 軸の名前の y。横は `maxAt` に右寄せ。 */
  readonly axisNameY: number
  readonly points: readonly { readonly key: string; readonly at: number; readonly cy: number }[]
  readonly dotRadius: number
  readonly lines: readonly SamplesLine[]
  /** 図の読み上げの文（点の数・中央値・目標）。 */
  readonly description: string
}

export function samplesLayoutOf(part: SamplesPart): SamplesLayout {
  const sorted = sortBy(
    part.values.map((value, index) => ({ value, index })),
    (sample) => sample.value,
  )
  const median = quantileOf(
    sorted.map((sample) => sample.value),
    0.5,
  )
  const { axis, step, ticks } = axisOf([
    ...part.values,
    ...(part.target === undefined ? [] : [part.target.value]),
  ])
  const tickDigits = digitsOf(ticks, decimalsOf(step))
  const numberText = (value: number) => value.toFixed(digitsOf([value], tickDigits))
  const medianMark: LineMark = {
    kind: "median",
    at: positionOf(axis, median),
    text: `中央値 ${numberText(median)} ${part.unit}`,
  }
  const targetMarks: readonly LineMark[] =
    part.target === undefined
      ? []
      : [
          {
            kind: "target",
            at: positionOf(axis, part.target.value),
            text: `${part.target.label} ${numberText(part.target.value)} ${part.unit}`,
          },
        ]
  const placed = placedMarksOf(medianMark, targetMarks[0])
  const rows = Math.max(...placed.map((mark) => mark.row)) + 1
  const ats = sorted.map((sample) => positionOf(axis, sample.value))
  const levels = stackLevelsOf(ats)
  const levelCount = Math.max(...levels) + 1
  const gap =
    levelCount === 1
      ? STACK_GAP
      : Math.min(STACK_GAP, (STACK_MAX - DOT_LIFT - DOT_RADIUS) / (levelCount - 1))
  const stackHeight = DOT_LIFT + DOT_RADIUS + (levelCount - 1) * gap
  const baseline = LABEL_TOP + rows * LABEL_ROW + LABEL_GAP + Math.max(stackHeight, STACK_MIN)
  const axisNameY = baseline + AXIS_NAME_GAP
  return {
    height: axisNameY + BOTTOM_GAP,
    baseline,
    minAt: positionOf(axis, axis.min),
    maxAt: positionOf(axis, axis.max),
    ticks: ticks.map((tick, index) => ({
      key: `tick-${String(index)}`,
      at: positionOf(axis, tick),
      text: tick.toFixed(tickDigits),
    })),
    tickBottom: baseline + TICK_LENGTH,
    tickTextY: baseline + TICK_TEXT_GAP,
    axisName: `${part.label}（${part.unit}）`,
    axisNameY,
    points: sorted.map((sample, order) => ({
      key: `point-${String(sample.index)}`,
      at: ats[order] ?? 0,
      cy: baseline - DOT_LIFT - (levels[order] ?? 0) * gap,
    })),
    dotRadius: DOT_RADIUS,
    lines: placed.map((mark) => {
      const top = LABEL_TOP + mark.row * LABEL_ROW
      return {
        kind: mark.kind,
        at: mark.at,
        text: mark.text,
        top,
        labelY: top + LABEL_BASELINE,
        anchor: mark.anchor,
      }
    }),
    description: [
      `${part.label}の計測値 ${String(part.values.length)} 点`,
      medianMark.text,
      ...targetMarks.map((mark) => mark.text),
    ].join("・"),
  }
}

/**
 * 値の全部が入る範囲と、範囲の両端を刻みの倍数にした目盛り。
 * 全部が同じ値なら、その値を中央に両側へ 1 刻み広げる。
 */
function axisOf(values: readonly number[]): {
  readonly axis: GaugeAxis
  readonly step: number
  readonly ticks: readonly number[]
} {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const step = niceStep((high > low ? high - low : Math.max(Math.abs(high), 1)) / TICK_TARGET)
  const axis =
    high > low
      ? {
          min: roundedTick(Math.floor(roundedTick(low / step)) * step),
          max: roundedTick(Math.ceil(roundedTick(high / step)) * step),
        }
      : { min: roundedTick(low - step), max: roundedTick(high + step) }
  const count = Math.round((axis.max - axis.min) / step)
  return {
    axis,
    step,
    ticks: Array.from({ length: count + 1 }, (_, index) => roundedTick(axis.min + index * step)),
  }
}

/** 刻み（1・2・5 の 10 の冪倍）を表せる小数の桁。 */
function decimalsOf(step: number): number {
  return Math.max(0, Math.ceil(-Math.log10(step) - 1e-9))
}

/** `decimals` 桁で全部の値を表せればその桁、表せなければ 1 桁足した桁。 */
function digitsOf(values: readonly number[], decimals: number): number {
  return values.every((value) => Number(value.toFixed(decimals)) === roundedTick(value))
    ? decimals
    : decimals + 1
}

/** 昇順の位置ごとに、各段の最後の点から点の間隔以上離れた一番下の段を選ぶ。 */
function stackLevelsOf(ats: readonly number[]): readonly number[] {
  return ats.reduce<{ readonly ends: readonly number[]; readonly levels: readonly number[] }>(
    (stack, at) => {
      const free = stack.ends.findIndex((end) => at - end >= DOT_SPAN)
      const level = free === -1 ? stack.ends.length : free
      return {
        ends: free === -1 ? [...stack.ends, at] : stack.ends.with(level, at),
        levels: [...stack.levels, level],
      }
    },
    { ends: [], levels: [] },
  ).levels
}

/**
 * 線のラベルの段と字の向き。線が 2 本なら段を分け、上の段にもう一方の線を入れず、
 * 下の段の字はもう一方の線から離れる向きに伸ばす。
 */
function placedMarksOf(median: LineMark, target?: LineMark): readonly PlacedMark[] {
  if (target === undefined) {
    return [{ ...median, row: 0, anchor: anchorOf(median.at) === "end" ? "end" : "start" }]
  }
  const [left, right] = median.at <= target.at ? [median, target] : [target, median]
  if (anchorOf(right.at) !== "end") {
    return [
      { ...left, row: 0, anchor: "start" },
      { ...right, row: 1, anchor: "start" },
    ]
  }
  return [
    { ...right, row: 0, anchor: "end" },
    { ...left, row: 1, anchor: anchorOf(left.at) === "start" ? "start" : "end" },
  ]
}
