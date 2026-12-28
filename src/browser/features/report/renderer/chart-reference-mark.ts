// 折れ線・棒の基準線（目標・上限の点線と名前。横棒は垂直の線と上端の名前）と、点の注記（輪の印と字）を描く。
// 中身は `options.plugins["tsukumo-chart-marks"]` から読む。

import { sumBy } from "remeda"
import { z } from "zod"

import type { ChartMarks } from "../domain/chart-config.ts"
import { directLabelOptionOf, isShareRows } from "./chart-direct-label-option.ts"
import {
  ARROW_HEAD,
  clearBoxIndex,
  LABEL_OFFSET,
  NAME_ROW_STEP,
  placeNamesInRows,
  REFERENCE_NAME_GAP,
  referenceLabelLines,
  type Segment,
  SERIES_SIDE_PADDING,
  spreadLabels,
  wrapToWidth,
} from "./chart-label-layout.ts"
import { resolveColor } from "./theme-color.ts"

const MARKS_PLUGIN_ID = "tsukumo-chart-marks"
const REFERENCE_DASH = [6, 5]
const REFERENCE_WIDTH = 1.5
const REFERENCE_LABEL_GAP = 14
const RING_RADIUS = 6
const RING_WIDTH = 2
const NOTE_GAP = 10
const NOTE_LINE_HEIGHT = 16
const NOTE_LIST_GAP = 12
const BADGE_RADIUS = 8

const marksSchema = z.object({
  references: z.array(z.object({ value: z.number(), label: z.string() })),
  annotations: z.array(z.object({ series: z.number(), index: z.number(), text: z.string() })),
})

export type ReferenceLabel = { readonly y: number; readonly text: string }

type MarksSource = {
  readonly config: { readonly type: string }
  readonly options: {
    readonly indexAxis: string
    readonly plugins: Readonly<Record<string, unknown>>
  }
}

export function chartMarksOf(chart: MarksSource): ChartMarks {
  const parsed = marksSchema.safeParse(chart.options.plugins[MARKS_PLUGIN_ID])
  return parsed.success ? parsed.data : { references: [], annotations: [] }
}

/** 基準線の値が描く範囲に入るよう、値の軸（縦棒・折れ線は `y`、横棒は `x`）の範囲を広げる。 */
export function widenToReferences(
  chart: MarksSource,
  scale: { readonly id: string; min: number; max: number },
): void {
  const values = chartMarksOf(chart).references.map(({ value }) => value)
  if (scale.id !== valueAxisId(chart) || values.length === 0) {
    return
  }
  scale.min = Math.min(scale.min, ...values)
  scale.max = Math.max(scale.max, ...values)
}

/** 縦棒・折れ線の基準線の名前を、右の余白の上限に収まる行に分ける。`ctx` の字体で測る。 */
export function referenceLinesOf(ctx: CanvasRenderingContext2D, text: string): string[] {
  return referenceLabelLines(text, (line) => ctx.measureText(line).width, SERIES_SIDE_PADDING)
}

/** 基準線の右端の名前と、その線の縦の位置。描く領域が決まってから呼ぶ。 */
export function referenceLabelsOf(chart: ChartInstance): ReferenceLabel[] {
  const scale = chart.scales["y"]
  if (scale === undefined) {
    return []
  }
  return chartMarksOf(chart).references.map(({ value, label }) => ({
    y: scale.getPixelForValue(value),
    text: label,
  }))
}

/** 基準線を点の無い点線で引き、名前を描く領域の右に `labelYs`（重なりを離した位置）で書く。 */
export function drawReferences(
  chart: ChartInstance,
  references: readonly ReferenceLabel[],
  labelYs: readonly number[],
): void {
  const { ctx, chartArea } = chart
  const color = resolveColor(chart.canvas, "--report-chart-reference")
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = REFERENCE_WIDTH
  ctx.setLineDash(REFERENCE_DASH)
  references.forEach(({ y, text }, index) => {
    ctx.beginPath()
    ctx.moveTo(chartArea.left, y)
    ctx.lineTo(chartArea.right, y)
    ctx.stroke()
    ctx.textAlign = "left"
    ctx.textBaseline = "middle"
    const lines = referenceLinesOf(ctx, text)
    const top = (labelYs[index] ?? y) - ((lines.length - 1) * REFERENCE_LABEL_GAP) / 2
    lines.forEach((line, row) => {
      ctx.fillText(line, chartArea.right + LABEL_OFFSET, top + row * REFERENCE_LABEL_GAP)
    })
  })
  ctx.restore()
}

/** 棒の基準線を点の無い点線で引く。縦棒は水平の線と右端の名前、横棒は垂直の線と上端の名前。 */
export function drawBarReferences(chart: ChartInstance): void {
  if (chart.options.indexAxis !== "y") {
    const labels = referenceLabelsOf(chart)
    drawReferences(
      chart,
      labels,
      spreadLabels(
        labels.map(({ y }) => y),
        REFERENCE_LABEL_GAP,
        labels.map(({ text }) => referenceLinesOf(chart.ctx, text).length * REFERENCE_LABEL_GAP),
      ),
    )
    return
  }
  const { references } = chartMarksOf(chart)
  const scale = chart.scales["x"]
  if (scale === undefined || references.length === 0) {
    return
  }
  const { ctx, chartArea } = chart
  const color = resolveColor(chart.canvas, "--report-chart-reference")
  const positions = references.map(({ value }) => scale.getPixelForValue(value))
  const places = placeNamesInRows(
    positions,
    references.map(({ label }) => ctx.measureText(label).width),
    chart.width,
    REFERENCE_NAME_GAP,
  )
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = REFERENCE_WIDTH
  ctx.setLineDash(REFERENCE_DASH)
  ctx.textAlign = "center"
  ctx.textBaseline = "bottom"
  references.forEach(({ label }, index) => {
    const at = positions[index] ?? 0
    const place = places[index]
    ctx.beginPath()
    ctx.moveTo(at, chartArea.top)
    ctx.lineTo(at, chartArea.bottom)
    ctx.stroke()
    ctx.fillText(
      label,
      place?.x ?? at,
      chartArea.top - LABEL_OFFSET - (place?.row ?? 0) * NAME_ROW_STEP,
    )
  })
  ctx.restore()
}

/** 横棒の基準線の名前が並ぶ段の数。描く領域が決まる前に呼べるよう、値の順と名前の幅と図の幅だけで決める。 */
export function barReferenceRowCount(chart: ChartInstance): number {
  const { references } = chartMarksOf(chart)
  const { ctx } = chart
  const places = placeNamesInRows(
    references.map(({ value }) => value),
    references.map(({ label }) => ctx.measureText(label).width),
    chart.width,
    REFERENCE_NAME_GAP,
  )
  return places.reduce((most, { row }) => Math.max(most, row + 1), 1)
}

/** 注記があるとき、字のために空けておく高さ（輪の半径＋字の1行）。折れ線と1行の share は描く領域の上、行が2つ以上の share は各行の棒の下に取る。 */
export function annotationHeadroom(chart: ChartInstance): number {
  return chartMarksOf(chart).annotations.length === 0
    ? 0
    : RING_RADIUS + NOTE_GAP + NOTE_LINE_HEIGHT
}

/** 縦棒の注記の字を図の下に並べるために、描く領域の下に空けておく高さ。注記が無ければ 0。字体は呼ぶ側が決める。 */
export function annotationListHeight(chart: ChartInstance): number {
  const rows = noteListOf(chart).reduce((sum, lines) => sum + Math.max(1, lines.length), 0)
  return rows === 0 ? 0 : NOTE_LIST_GAP + rows * NOTE_LINE_HEIGHT
}

/**
 * 名指した点・棒・部分に輪の印を付け、注記の字を `notePlacesOf` の位置に書く。縦棒は番号の印と図の下の一覧にする。
 * 一覧は図の下端から `bottomReserve`（px）の上に置く。
 */
export function drawAnnotations(chart: ChartInstance, bottomReserve: number): void {
  const { ctx } = chart
  const color = resolveColor(chart.canvas, "--state-ng")
  const textColor = resolveColor(chart.canvas, "--report-ng-ink")
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = RING_WIDTH
  if (hasNumberedNotes(chart)) {
    chartMarksOf(chart).annotations.forEach(({ series, index }, at) => {
      const bar = chart.isDatasetVisible(series)
        ? chart.getDatasetMeta(series).data[index]
        : undefined
      if (bar !== undefined) {
        drawBadge(chart, at + 1, bar.x, bar.y + BADGE_RADIUS + RING_WIDTH)
      }
    })
    drawNoteList(chart, bottomReserve, textColor)
    ctx.restore()
    return
  }
  chartMarksOf(chart).annotations.forEach(({ series, index, text }) => {
    notePlacesOf(chart, series, index, ctx.measureText(text).width).forEach((place) => {
      ctx.beginPath()
      ctx.arc(place.ring.x, place.ring.y, place.radius ?? RING_RADIUS, 0, Math.PI * 2)
      ctx.stroke()
      ctx.textAlign = place.align
      ctx.textBaseline = place.baseline
      ctx.fillStyle = textColor
      ctx.fillText(text, place.text.x, place.text.y)
    })
  })
  ctx.restore()
}

function hasNumberedNotes(chart: ChartInstance): boolean {
  return chart.config.type === "bar" && chart.options.indexAxis !== "y"
}

/** 縦棒の注記は、棒の頭に番号の印だけを付け、字は番号つきで図の下に並べる。`ctx` の字体で折る。 */
function noteListOf(chart: ChartInstance): readonly (readonly string[])[] {
  if (!hasNumberedNotes(chart)) {
    return []
  }
  const limit = chart.width - BADGE_RADIUS * 2 - NOTE_GAP
  return chartMarksOf(chart).annotations.map(({ text }) =>
    wrapToWidth(text, (line) => chart.ctx.measureText(line).width, limit),
  )
}

function drawBadge(chart: ChartInstance, number: number, x: number, y: number): void {
  const { ctx } = chart
  ctx.beginPath()
  ctx.arc(x, y, BADGE_RADIUS, 0, Math.PI * 2)
  ctx.fill()
  ctx.save()
  ctx.fillStyle = resolveColor(chart.canvas, "--ground")
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillText(String(number), x, y + 0.5)
  ctx.restore()
}

function drawNoteList(chart: ChartInstance, bottomReserve: number, textColor: string): void {
  const { ctx } = chart
  let top = chart.height - bottomReserve - annotationListHeight(chart) + NOTE_LIST_GAP
  noteListOf(chart).forEach((lines, at) => {
    drawBadge(chart, at + 1, BADGE_RADIUS, top + NOTE_LINE_HEIGHT / 2)
    ctx.textAlign = "left"
    ctx.textBaseline = "middle"
    ctx.save()
    ctx.fillStyle = textColor
    lines.forEach((line, row) => {
      ctx.fillText(line, BADGE_RADIUS * 2 + NOTE_GAP, top + (row + 0.5) * NOTE_LINE_HEIGHT)
    })
    ctx.restore()
    top += Math.max(1, lines.length) * NOTE_LINE_HEIGHT
  })
}

type NotePlace = {
  readonly ring: { readonly x: number; readonly y: number }
  readonly text: { readonly x: number; readonly y: number }
  readonly align: CanvasTextAlign
  readonly baseline: CanvasTextBaseline
  /** 輪の半径。既定は `RING_RADIUS`。 */
  readonly radius?: number
}

/**
 * 輪と字の位置（名指しが外れて描けなければ空）。折れ線は系列の線が通らない点の近く（`linePointPlace`）に置く。
 * 縦棒は輪を棒の頭の内側に置いて字を棒の右隣（収まらなければ左隣）へ、横棒は輪を棒の端の内側に置いて字を棒の下の隙間へ、
 * share は輪を部分の上辺に置いて字をその上へ（行が2つ以上なら棒の上に行の名前があるので、下辺に置いて字をその下へ）、arrow は輪を前か後の端に置いて字を線の下へ書く。
 * 棒の頭・端の外には値の字があるので、輪はそこへ出さない。
 */
function notePlacesOf(
  chart: ChartInstance,
  series: number,
  index: number,
  textWidth: number,
): readonly NotePlace[] {
  const { chartArea } = chart
  const middle = (chartArea.left + chartArea.right) / 2
  const inset = RING_RADIUS + RING_WIDTH
  const mode = directLabelOptionOf(chart)?.mode
  if (mode === "arrow") {
    // 輪は矢じりの外を囲み、字はその分下げる
    const radius = ARROW_HEAD + RING_WIDTH + 1
    const bar = chart.getDatasetMeta(0).data[index]
    const pair: unknown = chart.data.datasets[0]?.data[index]
    const pairScale = chart.scales["x"]
    const value = Array.isArray(pair) ? pair[series] : undefined
    if (bar === undefined || pairScale === undefined || typeof value !== "number") {
      return []
    }
    const x = pairScale.getPixelForValue(value)
    const gap = NOTE_GAP + radius - RING_RADIUS
    return [{ ...belowPoint(x, bar.y, middle, chartArea.bottom, gap), radius }]
  }
  const bar = chart.getDatasetMeta(series).data[index]
  if (bar === undefined || !chart.isDatasetVisible(series)) {
    return []
  }
  if (chart.config.type !== "bar") {
    return [linePointPlace(chart, bar.x, bar.y, textWidth)]
  }
  const horizontal = chart.options.indexAxis === "y"
  const scale = chart.scales["x"]
  if (mode === "share" && scale !== undefined) {
    const before = sumBy(chart.data.datasets.slice(0, series), ({ data }) => {
      const value = data[index]
      return typeof value === "number" ? value : 0
    })
    const center = (scale.getPixelForValue(before) + bar.x) / 2
    const side = isShareRows(chart) ? 1 : -1
    const edge = bar.y + (side * bar.height) / 2
    return [
      {
        ring: { x: center, y: edge },
        text: {
          x: Math.min(
            Math.max(center, chartArea.left + textWidth / 2),
            chartArea.right - textWidth / 2,
          ),
          y: edge + side * (RING_RADIUS + 2),
        },
        align: "center",
        baseline: side === 1 ? "top" : "bottom",
      },
    ]
  }
  if (horizontal) {
    return [
      {
        ring: { x: bar.x - inset, y: bar.y },
        text: { x: bar.x, y: bar.y + bar.height / 2 + 2 },
        align: "right",
        baseline: "top",
      },
    ]
  }
  const fitsRight = bar.x + bar.width / 2 + NOTE_GAP + textWidth <= chartArea.right
  return [
    {
      ring: { x: bar.x, y: bar.y + inset },
      text: {
        x: bar.x + (fitsRight ? 1 : -1) * (bar.width / 2 + NOTE_GAP),
        y: bar.y + inset,
      },
      align: fitsRight ? "left" : "right",
      baseline: "middle",
    },
  ]
}

function valueAxisId(chart: MarksSource): string {
  return chart.config.type === "bar" && chart.options.indexAxis === "y" ? "x" : "y"
}

function belowPoint(
  x: number,
  y: number,
  middle: number,
  bottom: number,
  gap: number = NOTE_GAP,
): NotePlace {
  const toLeft = x > middle
  const below = y + gap + NOTE_LINE_HEIGHT <= bottom
  return {
    ring: { x, y },
    text: { x: x + (toLeft ? -NOTE_GAP : NOTE_GAP), y: y + (below ? gap : -gap) },
    align: toLeft ? "right" : "left",
    baseline: below ? "top" : "bottom",
  }
}

// 折れ線の注記は、点の下・上・左右の反対側、さらに下へずらした順に、系列の線が通らない位置を選ぶ。
// どれも線が通るときは点の下（収まらなければ上）に置く。
function linePointPlace(chart: ChartInstance, x: number, y: number, textWidth: number): NotePlace {
  const { chartArea } = chart
  const fallback = belowPoint(x, y, (chartArea.left + chartArea.right) / 2, chartArea.bottom)
  const preferred = fallback.align === "right" ? -1 : 1
  const sides = [preferred, -preferred]
  const offsets = [
    ...sides.flatMap((side) => [
      { side, dy: NOTE_GAP },
      { side, dy: -NOTE_GAP },
    ]),
    ...[1, 2, 3, 4].flatMap((step) =>
      sides.map((side) => ({ side, dy: NOTE_GAP + step * NOTE_LINE_HEIGHT })),
    ),
  ]
  const places: readonly NotePlace[] = offsets.map(({ side, dy }) => ({
    ring: { x, y },
    text: { x: x + side * NOTE_GAP, y: y + dy },
    align: side < 0 ? "right" : "left",
    baseline: dy < 0 ? "bottom" : "top",
  }))
  const boxes = places.map(({ text, align, baseline }) => {
    const left = align === "right" ? text.x - textWidth : text.x
    const top = baseline === "bottom" ? text.y - NAME_ROW_STEP : text.y
    return { left, right: left + textWidth, top, bottom: top + NAME_ROW_STEP }
  })
  // 上の候補は、描く領域の上に空けた高さも使える
  const area = { ...chartArea, top: chartArea.top - annotationHeadroom(chart) }
  return places[clearBoxIndex(boxes, area, seriesSegments(chart))] ?? fallback
}

function seriesSegments(chart: ChartInstance): readonly Segment[] {
  return chart.data.datasets.flatMap((_, series) => {
    const points = chart.isDatasetVisible(series) ? chart.getDatasetMeta(series).data : []
    return points.slice(1).flatMap((to, at) => {
      const from = points[at]
      return from !== undefined && [from.x, from.y, to.x, to.y].every(Number.isFinite)
        ? [{ from, to }]
        : []
    })
  })
}
