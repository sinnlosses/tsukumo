// 計測値の分布の入力から、軸の範囲と目盛り・点の位置・中央値と目標の線とラベルの位置を決める。
// 値の軸は横が値で点を積み、測った順の軸は横が回の順で縦が値。
// 横は 0〜1 の割合、縦と列の幅は画素で返す。描く部品は計算せずに写す。

import { sortBy, zip } from "remeda"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import { quantileOf } from "../../../../shared/report/plot-quantile.ts"
import { niceStep, roundedTick } from "../domain/chart-config.ts"
import { textWidth } from "../domain/graph-fold-text.ts"
import { type GaugeAxis, positionOf } from "./gauge-layout.ts"

type SamplesPart = Extract<A2uiReportComponent, { readonly component: "Samples" }>

/** 目盛りの数の目安。刻みは軸の幅をこれで割った値を 1・2・5 の 10 の冪倍に丸めて決める。 */
const TICK_TARGET = 5

const DOT_RADIUS = 5

/** 幅 390 の画で図が取る幅（px）。 */
const NARROW_FRAME = 346

/** 点が重ならない最小の間隔（軸の割合）。幅 390 の画の器で点の直径 10px に当たる。 */
const DOT_SPAN = (DOT_RADIUS * 2) / NARROW_FRAME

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

/** 字の幅の見積もりに使う字の大きさ（px）。図の字は包みの Text の段を継ぐ。 */
const FONT_SIZE = 13

/** 札の字を線から離す量（px）。描く部品が `dx` に写す。 */
export const LABEL_OFFSET = { start: 6, end: -6 } as const

/** 測った順の軸の、一番上の目盛りの線の y。上に軸の名前の行を空ける。 */
const PLOT_TOP = LABEL_TOP + LABEL_ROW + 8

const PLOT_HEIGHT = 150

/** 字の基準線を線の y から下げる量。字の高さの中央が線に乗る。 */
const TEXT_CENTER = 4

/** 目盛りの字と面、面と線の名前のあいだの空き。 */
const COLUMN_GAP = 6

/** 外れた点の値の字と点のあいだの空き、字の高さ（基準線から上）。 */
const OFF_LABEL_GAP = 3
const OFF_LABEL_HEIGHT = 10

/** 横に並ぶ字どうしに最低限空ける幅（px）。 */
const TEXT_SPACE = 4

type OffSide = "above" | "below"

const RUN_TICK_GAP = 18
const RUN_NAME_GAP = 36

export type SamplesLineKind = "median" | "target" | "secondTarget"

const TARGET_LINE_KINDS = ["target", "secondTarget"] as const satisfies readonly SamplesLineKind[]

type LineMark = {
  readonly kind: SamplesLineKind
  readonly value: number
  readonly text: string
}

type LineAnchor = "start" | "end"

/** `width` は札の字（外れの字を含む）の見積もりの幅（px）。 */
type ValueAxisMark = LineMark & { readonly at: number; readonly width: number }

type PlacedMark = ValueAxisMark & {
  readonly row: number
  readonly anchor: LineAnchor
}

export type ValueAxisLine = {
  readonly kind: SamplesLineKind
  readonly at: number
  readonly text: string
  /** 線の上端の y。自分のラベルの段の上端で、上の段に下の段の線は入らない。 */
  readonly top: number
  readonly labelY: number
  /** `start` は線の右へ、`end` は線の左へ字を伸ばす。 */
  readonly anchor: LineAnchor
  /** 目標の線の 1 本目にだけ付く「外れ n 点」。外れが 0 点か外れを判定しないときは空。 */
  readonly offText: string
}

export type OrderAxisLine = {
  readonly kind: SamplesLineKind
  readonly y: number
  readonly text: string
  /** 右の列の字の基準線の y。近い線どうしは字の段が重ならないよう下へずらす。 */
  readonly labelY: number
}

type Point = {
  readonly key: string
  readonly at: number
  readonly cy: number
  /** 目標の線の 1 本目より悪い側にある点。 */
  readonly offTarget: boolean
}

type Tick = { readonly key: string; readonly at: number; readonly text: string }

type RunTick = Tick & { readonly offTarget: boolean }

/** 値の軸の目盛り。端の目盛りは字の半分が器の外へ出ないよう、端の側に揃える。 */
type ValueAxisTick = Tick & {
  readonly anchor: "start" | "middle" | "end"
  /** 隣の目盛りの字と横に重なるときは false。目盛りの線は残し、字だけ描かない。 */
  readonly labeled: boolean
}

/** 測った順の軸で、外れた点のそばに置く値の字。`at` は点の面の幅に対する割合、`y` は字の基準線。 */
type OffLabel = {
  readonly key: string
  readonly at: number
  readonly y: number
  readonly text: string
}

type SamplesFrame = {
  readonly height: number
  readonly axisName: string
  readonly dotRadius: number
  /** 図の読み上げの文（点の数・中央値・目標）。 */
  readonly description: string
}

type ValueAxisLayout = SamplesFrame & {
  readonly axis: "value"
  /** 軸の y。 */
  readonly baseline: number
  readonly minAt: number
  readonly maxAt: number
  readonly ticks: readonly ValueAxisTick[]
  /** 目盛りの短い線の下端の y。 */
  readonly tickBottom: number
  readonly tickTextY: number
  /** 軸の名前の y。横は `maxAt` に右寄せ。 */
  readonly axisNameY: number
  readonly points: readonly Point[]
  readonly lines: readonly ValueAxisLine[]
}

/** 左の目盛りの字の列・点の面・右の線の名前の列を横に並べる。`at` は点の面の幅に対する割合。 */
type OrderAxisLayout = SamplesFrame & {
  readonly axis: "order"
  readonly tickColumnWidth: number
  readonly labelColumnWidth: number
  /** 軸の名前の y。横は点の面の左端。 */
  readonly axisNameY: number
  /** 値の目盛り。線は点の面を横切り、字は左の列に右寄せで置く。 */
  readonly valueTicks: readonly {
    readonly key: string
    readonly y: number
    readonly textY: number
    readonly text: string
  }[]
  /** 回の目盛り（1・刻みの倍数・最後の回・外れた回）。外れた回の字と重なる目盛りは外す。 */
  readonly runTicks: readonly RunTick[]
  readonly offLabels: readonly OffLabel[]
  readonly runTickY: number
  readonly runAxisName: string
  /** 回の軸の名前の y。横は点の面の右端に右寄せ。 */
  readonly runAxisNameY: number
  /** 測った順の点。`key` の番号が測った回（0 始まり）。 */
  readonly points: readonly Point[]
  readonly lines: readonly OrderAxisLine[]
}

export type SamplesLayout = ValueAxisLayout | OrderAxisLayout

export function samplesLayoutOf(part: SamplesPart): SamplesLayout {
  const median = quantileOf(
    sortBy(part.values, (value) => value),
    0.5,
  )
  const { axis, step, ticks } = axisOf([...part.values, ...part.target.map((line) => line.value)])
  const tickDigits = digitsOf(ticks, decimalsOf(step))
  const numberText = (value: number) => groupedOf(value, digitsOf([value], tickDigits))
  const marks: readonly LineMark[] = [
    { kind: "median", value: median, text: `中央値 ${numberText(median)} ${part.unit}` },
    ...zip(part.target, TARGET_LINE_KINDS).map(([line, kind]) => ({
      kind,
      value: line.value,
      text: targetTextOf(line.label, numberText(line.value), part.unit),
    })),
  ]
  const offs = offTargetsOf(part)
  const offCount = offs.filter(Boolean).length
  const offText = offCount > 0 ? `外れ ${String(offCount)} 点` : ""
  const scale = {
    axis,
    ticks: ticks.map((tick) => ({ value: tick, text: groupedOf(tick, tickDigits) })),
    marks,
    offs,
    offText,
    offSide: part.better === "up" ? ("below" as const) : ("above" as const),
    numberText,
    frame: {
      axisName: `${part.label}（${part.unit}）`,
      description: [
        `${part.label}の計測値 ${String(part.values.length)} 点`,
        ...marks.map((mark) =>
          mark.kind === "target" && offText !== "" ? `${mark.text} ${offText}` : mark.text,
        ),
      ].join("・"),
    },
  }
  return part.axis === "order"
    ? orderAxisLayoutOf(part.values, scale)
    : valueAxisLayoutOf(part.values, scale)
}

type SamplesScale = {
  readonly axis: GaugeAxis
  readonly ticks: readonly { readonly value: number; readonly text: string }[]
  readonly marks: readonly LineMark[]
  /** 値ごとに、目標の線の 1 本目より悪い側か。 */
  readonly offs: readonly boolean[]
  readonly offText: string
  /** 外れた点の値の字を置く側。悪い側（down は上・up は下）を先に選ぶ。 */
  readonly offSide: OffSide
  readonly numberText: (value: number) => string
  readonly frame: Pick<SamplesFrame, "axisName" | "description">
}

/** 目標の線の 1 本目より悪い側の値。等しい値は外れにしない。向きを省くか目標が無ければ外れを判定しない。 */
function offTargetsOf(part: SamplesPart): readonly boolean[] {
  const goal = part.target[0]
  return part.values.map((value) =>
    goal === undefined
      ? false
      : part.better === "down"
        ? value > goal.value
        : part.better === "up" && value < goal.value,
  )
}

/** `digits` 桁の小数で、整数部を 3 桁ごとに区切った字。 */
function groupedOf(value: number, digits: number): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value === 0 ? 0 : value)
}

/** 線の名前に値の字が数として含まれていれば、値と単位は足さない。区切り無しで書いた数も同じ値として照らす。 */
function targetTextOf(label: string, valueText: string, unit: string): string {
  const spellings = new Set([valueText, valueText.replaceAll(",", "")])
  const found = [...spellings].some((spelling) => {
    const escaped = spelling.replaceAll(/[.\-,]/g, String.raw`\$&`)
    return new RegExp(`(?<![\\d.])${escaped}(?![\\d.]|,\\d)`).test(label)
  })
  return found ? label : `${label} ${valueText} ${unit}`
}

function valueAxisLayoutOf(values: readonly number[], scale: SamplesScale): ValueAxisLayout {
  const { axis, ticks, marks, frame } = scale
  const sorted = sortBy(
    values.map((value, index) => ({ value, index })),
    (sample) => sample.value,
  )
  const placed = placedRowsOf(
    sortBy(
      marks.map((mark) => ({
        ...mark,
        at: positionOf(axis, mark.value),
        width: textWidth(
          mark.kind === "target" && scale.offText !== ""
            ? `${mark.text}・${scale.offText}`
            : mark.text,
          FONT_SIZE,
        ),
      })),
      (mark) => mark.at,
    ),
  )
  const ats = sorted.map((sample) => positionOf(axis, sample.value))
  const levels = stackLevelsOf(ats)
  const levelCount = Math.max(...levels) + 1
  const gap =
    levelCount === 1
      ? STACK_GAP
      : Math.min(STACK_GAP, (STACK_MAX - DOT_LIFT - DOT_RADIUS) / (levelCount - 1))
  const stackHeight = DOT_LIFT + DOT_RADIUS + (levelCount - 1) * gap
  const baseline =
    LABEL_TOP + placed.length * LABEL_ROW + LABEL_GAP + Math.max(stackHeight, STACK_MIN)
  const axisNameY = baseline + AXIS_NAME_GAP
  return {
    ...frame,
    axis: "value",
    height: axisNameY + BOTTOM_GAP,
    baseline,
    minAt: positionOf(axis, axis.min),
    maxAt: positionOf(axis, axis.max),
    ticks: valueTicksOf(
      ticks.map((tick, index) => ({
        key: `tick-${String(index)}`,
        at: positionOf(axis, tick.value),
        text: tick.text,
      })),
    ),
    tickBottom: baseline + TICK_LENGTH,
    tickTextY: baseline + TICK_TEXT_GAP,
    axisNameY,
    points: sorted.map((sample, order) => ({
      key: `point-${String(sample.index)}`,
      at: ats[order] ?? 0,
      cy: baseline - DOT_LIFT - (levels[order] ?? 0) * gap,
      offTarget: scale.offs[sample.index] ?? false,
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
        offText: mark.kind === "target" ? scale.offText : "",
      }
    }),
  }
}

function orderAxisLayoutOf(values: readonly number[], scale: SamplesScale): OrderAxisLayout {
  const { axis, ticks, marks, frame } = scale
  const plotBottom = PLOT_TOP + PLOT_HEIGHT
  const yOf = (value: number) =>
    plotBottom - ((value - axis.min) / (axis.max - axis.min)) * PLOT_HEIGHT
  const tickColumnWidth = columnWidthOf(ticks.map((tick) => tick.text))
  const labelColumnWidth = columnWidthOf(marks.map((mark) => mark.text))
  const band = (NARROW_FRAME - tickColumnWidth - labelColumnWidth) / values.length
  const atOf = (index: number) => (index + 0.5) / values.length
  const lines = spreadLabels(
    marks.map((mark) => ({
      kind: mark.kind,
      y: yOf(mark.value),
      text: mark.text,
      labelY: yOf(mark.value) + TEXT_CENTER,
    })),
  )
  const runTickY = plotBottom + RUN_TICK_GAP
  const runAxisNameY = plotBottom + RUN_NAME_GAP
  const dotRadius = Math.min(DOT_RADIUS, band / 2 - 0.5)
  const plotWidth = band * values.length
  const offRuns = values.flatMap((_, index) => (scale.offs[index] === true ? [index + 1] : []))
  return {
    ...frame,
    axis: "order",
    height: Math.max(runAxisNameY, ...lines.map((line) => line.labelY)) + BOTTOM_GAP,
    tickColumnWidth,
    labelColumnWidth,
    axisNameY: LABEL_TOP + LABEL_BASELINE,
    valueTicks: ticks.map((tick, index) => ({
      key: `tick-${String(index)}`,
      y: yOf(tick.value),
      textY: yOf(tick.value) + TEXT_CENTER,
      text: tick.text,
    })),
    runTicks: runTicksWithOffOf(values.length, offRuns, plotWidth).map((tick) => ({
      key: `run-${String(tick.run)}`,
      at: atOf(tick.run - 1),
      text: String(tick.run),
      offTarget: tick.offTarget,
    })),
    offLabels: offLabelsOf(values, scale, { yOf, plotWidth, dotRadius }),
    runTickY,
    runAxisName: "測った順（回目）",
    runAxisNameY,
    points: values.map((value, index) => ({
      key: `point-${String(index)}`,
      at: atOf(index),
      cy: yOf(value),
      offTarget: scale.offs[index] ?? false,
    })),
    dotRadius,
    lines,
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
 * 位置の昇順の線に、ラベルの段と字の向きを下の段から1本ずつ決める。
 * 下の段の字は上の段の線と交わらない向きに伸ばす。右端の線を右へ、それが `NARROW_FRAME` の器の右端を
 * 越えるなら左端の線を左へ、それも左端を越えるなら左端の線を右へ伸ばす。一番上の段は右へ、越えるなら左へ伸ばす。
 */
function placedRowsOf(marks: readonly ValueAxisMark[]): readonly PlacedMark[] {
  const left = marks[0]
  const right = marks.at(-1)
  if (left === undefined || right === undefined) {
    return []
  }
  const row = marks.length - 1
  if (row === 0) {
    return [{ ...left, row, anchor: fitsEnd(left) && !fitsStart(left) ? "end" : "start" }]
  }
  const [mark, anchor]: readonly [ValueAxisMark, LineAnchor] = fitsStart(right)
    ? [right, "start"]
    : fitsEnd(left)
      ? [left, "end"]
      : [left, "start"]
  return [...placedRowsOf(marks.filter((other) => other !== mark)), { ...mark, row, anchor }]
}

/** 字を線の右へ伸ばして `NARROW_FRAME` の器の右端に収まるか。 */
function fitsStart(mark: ValueAxisMark): boolean {
  return mark.at * NARROW_FRAME + LABEL_OFFSET.start + mark.width <= NARROW_FRAME
}

/** 字を線の左へ伸ばして器の左端に収まるか。 */
function fitsEnd(mark: ValueAxisMark): boolean {
  return mark.at * NARROW_FRAME + LABEL_OFFSET.end - mark.width >= 0
}

/** 両端の目盛りを先に、次に左から順に、すでに字を残した目盛りと横に重ならないものだけ字を残す。 */
function valueTicksOf(ticks: readonly Tick[]): readonly ValueAxisTick[] {
  const placed = ticks.map((tick) => {
    const anchor = tickAnchorOf(tick.at, tick.text)
    const width = textWidth(tick.text, FONT_SIZE)
    const x = tick.at * NARROW_FRAME
    const left = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2
    return { tick, anchor, left, right: left + width }
  })
  const order = [...new Set([0, placed.length - 1, ...placed.keys()])]
  const kept = order.reduce<readonly number[]>((accepted, index) => {
    const self = placed[index]
    const clear = accepted.every((other) => {
      const box = placed[other]
      return (
        self === undefined ||
        box === undefined ||
        self.left >= box.right + TEXT_SPACE ||
        box.left >= self.right + TEXT_SPACE
      )
    })
    return clear ? [...accepted, index] : accepted
  }, [])
  return placed.map(({ tick, anchor }, index) => ({
    ...tick,
    anchor,
    labeled: kept.includes(index),
  }))
}

/** 目盛りの字の半分が器の端を越えるなら、端の側に揃える。 */
function tickAnchorOf(at: number, text: string): ValueAxisTick["anchor"] {
  const half = textWidth(text, FONT_SIZE) / 2
  return at * NARROW_FRAME - half < 0
    ? "start"
    : at * NARROW_FRAME + half > NARROW_FRAME
      ? "end"
      : "middle"
}

/** 字の幅の見積もりの最大に空きを足した列の幅。 */
function columnWidthOf(texts: readonly string[]): number {
  return Math.ceil(Math.max(...texts.map((text) => textWidth(text, FONT_SIZE)))) + COLUMN_GAP
}

/** 上の字から順に、前の字の基準線から1段に満たない字を1段下へずらす。上の線から順に返す。 */
function spreadLabels(lines: readonly OrderAxisLine[]): readonly OrderAxisLine[] {
  return sortBy(lines, (line) => line.labelY).reduce<readonly OrderAxisLine[]>((placed, line) => {
    const above = placed.at(-1)
    const labelY =
      above === undefined ? line.labelY : Math.max(line.labelY, above.labelY + LABEL_ROW)
    return [...placed, { ...line, labelY }]
  }, [])
}

type PlacedOffLabel = OffLabel & {
  /** 点の面の左端からの字の中心（px）。 */
  readonly x: number
  readonly width: number
}

/**
 * 外れた点の値の字。悪い側の点のそばに置き、面の上端か下端を越えるか、
 * その側の前の字と横に重なるときは反対側へ置く。どちら側も空きが無い点の字は描かない。
 */
function offLabelsOf(
  values: readonly number[],
  scale: SamplesScale,
  geometry: {
    readonly yOf: (value: number) => number
    readonly plotWidth: number
    readonly dotRadius: number
  },
): readonly OffLabel[] {
  const plotBottom = PLOT_TOP + PLOT_HEIGHT
  const sides: readonly OffSide[] =
    scale.offSide === "above" ? ["above", "below"] : ["below", "above"]
  const baselineOf = (cy: number, side: OffSide) =>
    side === "above"
      ? cy - geometry.dotRadius - OFF_LABEL_GAP
      : cy + geometry.dotRadius + OFF_LABEL_GAP + OFF_LABEL_HEIGHT
  const fits = (baseline: number, side: OffSide) =>
    side === "above" ? baseline - OFF_LABEL_HEIGHT >= PLOT_TOP : baseline <= plotBottom
  return values
    .reduce<readonly PlacedOffLabel[]>((placed, value, index) => {
      if (scale.offs[index] !== true) {
        return placed
      }
      const text = scale.numberText(value)
      const width = textWidth(text, FONT_SIZE)
      const x = ((index + 0.5) / values.length) * geometry.plotWidth
      const cy = geometry.yOf(value)
      const clear = (side: OffSide) =>
        !placed.some(
          (other) =>
            Math.abs(other.y - baselineOf(cy, side)) < OFF_LABEL_HEIGHT &&
            Math.abs(other.x - x) < (other.width + width) / 2 + TEXT_SPACE,
        )
      const side = sides.find(
        (candidate) => fits(baselineOf(cy, candidate), candidate) && clear(candidate),
      )
      if (side === undefined) {
        return placed
      }
      return [
        ...placed,
        {
          key: `off-${String(index)}`,
          at: (index + 0.5) / values.length,
          y: baselineOf(cy, side),
          text,
          x,
          width,
        },
      ]
    }, [])
    .map(({ key, at, y, text }) => ({ key, at, y, text }))
}

/**
 * 回の目盛りに外れた回を足す。外れた回の字と横に重なるほかの目盛りは外し、
 * 外れた回どうしが重なるときは先の回を残す。
 */
function runTicksWithOffOf(
  count: number,
  offRuns: readonly number[],
  plotWidth: number,
): readonly { readonly run: number; readonly offTarget: boolean }[] {
  const xOf = (run: number) => ((run - 0.5) / count) * plotWidth
  const overlaps = (a: number, b: number) =>
    Math.abs(xOf(a) - xOf(b)) <
    (textWidth(String(a), FONT_SIZE) + textWidth(String(b), FONT_SIZE)) / 2 + TEXT_SPACE
  const keptOff = offRuns.reduce<readonly number[]>(
    (kept, run) => (kept.some((other) => overlaps(run, other)) ? kept : [...kept, run]),
    [],
  )
  const base = runTicksOf(count).filter(
    (run) => keptOff.includes(run) || !keptOff.some((other) => overlaps(run, other)),
  )
  return sortBy([...new Set([...base, ...keptOff])], (run) => run).map((run) => ({
    run,
    offTarget: keptOff.includes(run),
  }))
}

/** 回の目盛り。1 と最後の回に、刻みの倍数のうち最後の回から刻みの半分以上離れたものを挟む。 */
function runTicksOf(count: number): readonly number[] {
  const step = Math.max(1, niceStep(count / TICK_TARGET))
  const multiples = Array.from(
    { length: Math.floor((count - 1) / step) },
    (_, index) => (index + 1) * step,
  ).filter((run) => run > 1 && count - run >= step / 2)
  return [1, ...multiples, count]
}
