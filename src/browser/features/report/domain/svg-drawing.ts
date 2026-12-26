// レポートの `svg` の塊を、描く順の図形（矩形・線・字）の並びに組む。

import { range, uniqueBy } from "remeda"

import type { LeafComponent } from "../../../../shared/report/report-block.ts"
import { plainInline } from "../../../../shared/report/report-inline-markdown.ts"
import { wrapped } from "./graph-fold-text.ts"

type SvgFigure = {
  readonly width: number
  readonly height: number
  readonly shapes: readonly SvgShape[]
  readonly legend: Extract<LeafComponent, { readonly kind: "svg" }>["legend"]
}

type SvgShape = Extract<LeafComponent, { readonly kind: "svg" }>["shapes"][number]

const SVG_ARROW_MARKER_ID = "report-svg-arrow"

const SVG_LABEL_FONT_SIZE = 14

const SVG_LABEL_INSET = 12

const SVG_LABEL_TOP_GAP = 8

const SVG_SUB_FONT_SIZE = 12

/** `top-left` の題の下に説明を置くときの、題の基線から説明の基線までの距離。 */
const SVG_SUB_LINE_GAP = 16

/** `center` で説明があるとき、行の塊を下へずらす量。 */
const SVG_SUB_NUDGE = 1

/** `center` の題と説明が、箱の左右の枠線との間に空ける幅。 */
const SVG_LABEL_SIDE_PADDING = 8

/** 題と説明の塊が、箱の高さのうち空けておく量。 */
const SVG_LABEL_BLOCK_MARGIN = 4

/** 箱の高さに収めるために字を小さくするときの下限。 */
const SVG_MIN_FONT_SIZE = 10

export type SvgTone = Exclude<Extract<SvgShape, { readonly kind: "rect" }>["tone"], "none">

/** 描く図形1つ。`tone` が無いときは色の目印を付けない。字の `sub` は説明の字（弱い色）。 */
export type SvgPrimitive =
  | {
      readonly kind: "rect"
      readonly x: number
      readonly y: number
      readonly width: number
      readonly height: number
      readonly emphasis: boolean
      readonly tone?: SvgTone
    }
  | {
      readonly kind: "line"
      readonly x1: number
      readonly y1: number
      readonly x2: number
      readonly y2: number
      /** 矢じりの定義の id。矢じりの無い線は持たない。 */
      readonly markerId?: string
      readonly dashed: boolean
      readonly tone?: SvgTone
    }
  | {
      readonly kind: "text"
      readonly x: number
      readonly y: number
      readonly text: string
      readonly fontSize: number
      readonly centered: boolean
      readonly anchor: "start" | "middle" | "end"
      readonly sub: boolean
    }

/**
 * 矢じりの定義1つ。WebKit は `context-stroke` を解さないので、線の色ごとに定義を分けて CSS が色を当てる。
 * `tone` は色の目印、`head` は変更の印と戻り道。どちらも無ければ線の既定の色。
 */
export type ArrowMarker = {
  readonly id: string
  readonly tone?: SvgTone
  readonly head?: "added" | "removed" | "changed" | "return"
}

export type SvgDrawing = {
  readonly width: number
  readonly height: number
  /** 線が `url(#…)` で指す矢じりの定義。 */
  readonly markers: readonly ArrowMarker[]
  readonly primitives: readonly SvgPrimitive[]
  readonly legend: SvgFigure["legend"]
}

/** `svg` の塊の図形を、描く順の図形の並びにする。色は持たず、`tone` の目印だけを運ぶ。 */
export function svgDrawingOf({ width, height, shapes, legend }: SvgFigure): SvgDrawing {
  return {
    width,
    height,
    markers: uniqueBy(
      shapes.flatMap((shape) =>
        shape.kind === "line" && shape.arrow ? [arrowMarkerOf({ tone: toneOf(shape.tone) })] : [],
      ),
      (marker) => marker.id,
    ),
    primitives: shapes.flatMap(svgShapePrimitives),
    legend,
  }
}

/** 線の見た目に対応する矢じりの定義。`head` があれば `tone` より先に効く。 */
export function arrowMarkerOf({ tone, head }: Omit<ArrowMarker, "id">): ArrowMarker {
  if (head !== undefined) {
    return { id: `${SVG_ARROW_MARKER_ID}-${head}`, head }
  }
  return tone === undefined
    ? { id: SVG_ARROW_MARKER_ID }
    : { id: `${SVG_ARROW_MARKER_ID}-tone-${tone}`, tone }
}

function toneOf(tone: Extract<SvgShape, { readonly kind: "rect" }>["tone"]): SvgTone | undefined {
  return tone === "none" ? undefined : tone
}

function svgShapePrimitives(shape: SvgShape): readonly SvgPrimitive[] {
  switch (shape.kind) {
    case "rect": {
      const rect: SvgPrimitive = {
        kind: "rect",
        x: shape.x,
        y: shape.y,
        width: shape.width,
        height: shape.height,
        emphasis: shape.emphasis,
        tone: toneOf(shape.tone),
      }
      if (shape.label.trim() === "") return [rect]
      return [rect, ...boxTextPrimitives(shape)]
    }
    case "line": {
      const line: SvgPrimitive = {
        kind: "line",
        x1: shape.x1,
        y1: shape.y1,
        x2: shape.x2,
        y2: shape.y2,
        markerId: shape.arrow ? arrowMarkerOf({ tone: toneOf(shape.tone) }).id : undefined,
        dashed: shape.dashed,
        tone: toneOf(shape.tone),
      }
      return shape.label.trim() === ""
        ? [line]
        : [
            line,
            svgText(
              (shape.x1 + shape.x2) / 2,
              (shape.y1 + shape.y2) / 2 - 6,
              plainInline(shape.label),
              { fontSize: SVG_LABEL_FONT_SIZE, centered: true, anchor: "middle", sub: false },
            ),
          ]
    }
    case "text":
      return [
        svgText(shape.x, shape.y, plainInline(shape.text), {
          fontSize: SVG_LABEL_FONT_SIZE,
          centered: false,
          anchor: shape.anchor,
          sub: false,
        }),
      ]
  }
}

type SvgRect = Extract<SvgShape, { readonly kind: "rect" }>

type BoxText = {
  readonly labelSize: number
  readonly subSize: number
  readonly labelLines: readonly string[]
  readonly subLines: readonly string[]
}

/** 箱の題と説明。箱の幅で行に折り、`center` は行の塊を枠の中心に、`top-left` は左上から下へ積む。 */
function boxTextPrimitives(shape: SvgRect): readonly SvgPrimitive[] {
  const { labelSize, subSize, labelLines, subLines } = fittedBoxText(shape)
  const topLeft = shape.labelAt === "top-left"
  const x = topLeft ? shape.x + SVG_LABEL_INSET : shape.x + shape.width / 2
  const labelPitch = linePitch(labelSize)
  const subPitch = linePitch(subSize)
  const subGap = topLeft ? SVG_SUB_LINE_GAP : centeredSubGap(labelSize, subSize)
  const labelSpan = (labelLines.length - 1) * labelPitch
  const blockSpan =
    labelSpan + (subLines.length === 0 ? 0 : subGap + (subLines.length - 1) * subPitch)
  const firstY = topLeft
    ? shape.y + SVG_LABEL_TOP_GAP + labelSize
    : shape.y + shape.height / 2 - blockSpan / 2 + (subLines.length === 0 ? 0 : SVG_SUB_NUDGE)
  const place = { centered: !topLeft, anchor: topLeft ? "start" : "middle" } as const
  return [
    ...labelLines.map((line, index) =>
      svgText(x, firstY + index * labelPitch, line, { ...place, fontSize: labelSize, sub: false }),
    ),
    ...subLines.map((line, index) =>
      svgText(x, firstY + labelSpan + subGap + index * subPitch, line, {
        ...place,
        fontSize: subSize,
        sub: true,
      }),
    ),
  ]
}

/** 高さに収まる最大の字の大きさで折る。下限の字でも収まらなければ下限で返し、字は省かない。 */
function fittedBoxText(shape: SvgRect): BoxText {
  const label = plainInline(shape.label)
  const sub = plainInline(shape.sub)
  const padding = shape.labelAt === "top-left" ? SVG_LABEL_INSET : SVG_LABEL_SIDE_PADDING
  const maxWidth = shape.width - padding * 2
  const wrappedAt = (labelSize: number): BoxText => {
    const subSize = Math.min(SVG_SUB_FONT_SIZE, labelSize)
    return {
      labelSize,
      subSize,
      labelLines: wrapped(label, labelSize, maxWidth),
      subLines: wrapped(sub, subSize, maxWidth),
    }
  }
  const sizes = range(SVG_MIN_FONT_SIZE + 1, SVG_LABEL_FONT_SIZE + 1).toReversed()
  return (
    sizes.map(wrappedAt).find((text) => boxTextHeight(shape.labelAt, text) <= shape.height) ??
    wrappedAt(SVG_MIN_FONT_SIZE)
  )
}

/** 箱の上端から下端までに要る高さの見積もり。 */
function boxTextHeight(
  labelAt: SvgRect["labelAt"],
  { labelSize, subSize, labelLines, subLines }: BoxText,
): number {
  const labelSpan = (labelLines.length - 1) * linePitch(labelSize)
  const subSpan = (subLines.length - 1) * linePitch(subSize)
  if (labelAt === "top-left") {
    const below = subLines.length === 0 ? 0 : SVG_SUB_LINE_GAP + subSpan
    return SVG_LABEL_TOP_GAP + labelSize + labelSpan + below + SVG_LABEL_BLOCK_MARGIN
  }
  const glyphs =
    subLines.length === 0 ? labelSize : centeredSubGap(labelSize, subSize) + subSpan + labelSize
  return labelSpan + glyphs + SVG_LABEL_BLOCK_MARGIN
}

function linePitch(fontSize: number): number {
  return Math.round(fontSize * 1.2)
}

/** `center` で、題の最後の行の中心から説明の最初の行の中心までの距離。 */
function centeredSubGap(labelSize: number, subSize: number): number {
  return (labelSize + subSize) / 2 + 5
}

/** `sub` は `rect` の説明の字。`report-notation-figure.css` が `data-sub` を目印に弱い色を当てる。 */
function svgText(
  x: number,
  y: number,
  text: string,
  {
    fontSize,
    centered,
    anchor,
    sub,
  }: {
    readonly fontSize: number
    readonly centered: boolean
    readonly anchor: "start" | "middle" | "end"
    readonly sub: boolean
  },
): SvgPrimitive {
  return {
    kind: "text",
    x,
    y,
    text,
    fontSize,
    centered,
    anchor,
    sub,
  }
}
