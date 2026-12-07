// レポートの `svg` の塊を、描く順の図形（矩形・線・字）の並びに組む。

import type { LeafComponent } from "../../../../shared/report/report-block.ts"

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

/** `center` で説明があるとき、題を枠の中心から上げる量。 */
const SVG_SUB_LABEL_SHIFT = 8

/** `center` で説明があるとき、説明を枠の中心から下げる量。 */
const SVG_SUB_DROP = 10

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
      readonly arrow: boolean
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

export type SvgDrawing = {
  readonly width: number
  readonly height: number
  /** 矢じりの定義の id。線の矢印はこの id を `url(#…)` で指す。 */
  readonly arrowMarkerId: string
  readonly primitives: readonly SvgPrimitive[]
  readonly legend: SvgFigure["legend"]
}

/** `svg` の塊の図形を、描く順の図形の並びにする。色は持たず、`tone` の目印だけを運ぶ。 */
export function svgDrawingOf({ width, height, shapes, legend }: SvgFigure): SvgDrawing {
  return {
    width,
    height,
    arrowMarkerId: SVG_ARROW_MARKER_ID,
    primitives: shapes.flatMap(svgShapePrimitives),
    legend,
  }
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
      const hasSub = shape.sub.trim() !== ""
      if (shape.labelAt === "top-left") {
        const labelY = shape.y + SVG_LABEL_FONT_SIZE + SVG_LABEL_TOP_GAP
        return [
          rect,
          svgText(shape.x + SVG_LABEL_INSET, labelY, shape.label, {
            centered: false,
            anchor: "start",
            sub: false,
          }),
          ...(hasSub
            ? [
                svgText(shape.x + SVG_LABEL_INSET, labelY + SVG_SUB_LINE_GAP, shape.sub, {
                  centered: false,
                  anchor: "start",
                  sub: true,
                }),
              ]
            : []),
        ]
      }
      const centerX = shape.x + shape.width / 2
      const centerY = shape.y + shape.height / 2
      if (!hasSub) {
        return [
          rect,
          svgText(centerX, centerY, shape.label, { centered: true, anchor: "middle", sub: false }),
        ]
      }
      return [
        rect,
        svgText(centerX, centerY - SVG_SUB_LABEL_SHIFT, shape.label, {
          centered: true,
          anchor: "middle",
          sub: false,
        }),
        svgText(centerX, centerY + SVG_SUB_DROP, shape.sub, {
          centered: true,
          anchor: "middle",
          sub: true,
        }),
      ]
    }
    case "line": {
      const line: SvgPrimitive = {
        kind: "line",
        x1: shape.x1,
        y1: shape.y1,
        x2: shape.x2,
        y2: shape.y2,
        arrow: shape.arrow,
        dashed: shape.dashed,
        tone: toneOf(shape.tone),
      }
      return shape.label.trim() === ""
        ? [line]
        : [
            line,
            svgText((shape.x1 + shape.x2) / 2, (shape.y1 + shape.y2) / 2 - 6, shape.label, {
              centered: true,
              anchor: "middle",
              sub: false,
            }),
          ]
    }
    case "text":
      return [
        svgText(shape.x, shape.y, shape.text, {
          centered: false,
          anchor: shape.anchor,
          sub: false,
        }),
      ]
  }
}

/** `sub` は `rect` の説明の字。`report-notation-figure.css` が `data-sub` を目印に弱い色を当てる。 */
function svgText(
  x: number,
  y: number,
  text: string,
  {
    centered,
    anchor,
    sub,
  }: {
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
    fontSize: sub ? SVG_SUB_FONT_SIZE : SVG_LABEL_FONT_SIZE,
    centered,
    anchor,
    sub,
  }
}
