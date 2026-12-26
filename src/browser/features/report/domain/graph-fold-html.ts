// 帯の配置の図を、描く要素ごとの値にする。色は data 属性で運び、見た目は CSS が決める。

import { uniqueBy } from "remeda"

import type { GraphChange } from "../../../../shared/report/graph-source.ts"
import {
  BAND_LINE_HEIGHT,
  BAND_TEXT_INSET,
  CONNECTOR_RADIUS,
  EDGE_FONT_SIZE,
  EDGE_LINE_HEIGHT,
  LABEL_FONT_SIZE,
  LABEL_LINE_HEIGHT,
  NOTE_FONT_SIZE,
  NOTE_LINE_HEIGHT,
  type FoldBand,
  type FoldBandLook,
  type FoldBox,
  type FoldConnector,
  type FoldPath,
  type GraphFoldFigure,
  type MarkedTone,
} from "./graph-fold-figure.ts"
import { graphDashOf } from "./graph-mermaid-source.ts"
import { type ArrowMarker, arrowMarkerOf } from "./svg-drawing.ts"

const BAND_RADIUS = 10

type MarkedChange = Exclude<GraphChange, "unchanged">

/** 字1行。座標は小数1桁に丸めた数。`sub` は弱い色の字。 */
export type FoldText = {
  readonly x: number
  readonly y: number
  readonly fontSize: number
  readonly anchor?: "start" | "middle" | "end"
  readonly sub: boolean
  readonly text: string
}

export type FoldBandDrawing = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly rx: number
  readonly look: FoldBandLook
  /** 番号（帯が2本以上のとき）、続けて群の名前の行。 */
  readonly texts: readonly FoldText[]
}

export type FoldConnectorDrawing = {
  readonly cx: number
  readonly cy: number
  readonly r: number
  readonly letter: FoldText
}

export type FoldBoxDrawing = {
  readonly body:
    | {
        readonly kind: "rect"
        readonly x: number
        readonly y: number
        readonly width: number
        readonly height: number
        readonly rx: number
      }
    | { readonly kind: "polygon"; readonly points: string }
  readonly tone?: MarkedTone
  readonly change?: MarkedChange
  /** 名前の行、続けて説明の行。 */
  readonly texts: readonly FoldText[]
}

export type FoldPathDrawing = {
  readonly points: string
  readonly returns: boolean
  readonly tone?: MarkedTone
  readonly change?: MarkedChange
  /** `stroke-dasharray`。実線は持たない。 */
  readonly dash?: string
  /** 矢じりの定義の id。 */
  readonly markerId: string
  readonly labels: readonly FoldText[]
}

export type GraphFoldDrawing = {
  readonly width: number
  readonly height: number
  /** 線が `url(#…)` で指す矢じりの定義。 */
  readonly markers: readonly ArrowMarker[]
  readonly bands: readonly FoldBandDrawing[]
  readonly connectors: readonly FoldConnectorDrawing[]
  readonly paths: readonly FoldPathDrawing[]
  readonly boxes: readonly FoldBoxDrawing[]
}

/** 帯の図を、描く要素ごとの値にする（座標は小数1桁に丸める）。 */
export function graphFoldDrawingOf(figure: GraphFoldFigure): GraphFoldDrawing {
  return {
    width: figure.width,
    height: figure.height,
    markers: uniqueBy(figure.paths.map(pathMarker), (marker) => marker.id),
    bands: figure.bands.map((band) => bandDrawing(band, figure.bands.length > 1)),
    connectors: figure.connectors.map(connectorDrawing),
    paths: figure.paths.map(pathDrawing),
    boxes: figure.boxes.map(boxDrawing),
  }
}

/** 番号と名前の行は、主経路の行の中央にそろえて縦に並べる。 */
function bandDrawing(band: FoldBand, numbered: boolean): FoldBandDrawing {
  const number = numbered ? String(band.number) : undefined
  const lines = [...(number === undefined ? [] : [number]), ...band.nameLines]
  const top = band.rowY - (lines.length * BAND_LINE_HEIGHT) / 2
  return {
    x: rounded(band.x),
    y: rounded(band.y),
    width: rounded(band.width),
    height: rounded(band.height),
    rx: BAND_RADIUS,
    look: band.look,
    texts: lines.map((line, index): FoldText => ({
      x: rounded(band.x + BAND_TEXT_INSET),
      y: rounded(top + (index + 0.75) * BAND_LINE_HEIGHT),
      fontSize: EDGE_FONT_SIZE,
      anchor: "start",
      sub: index === 0 && number !== undefined,
      text: line,
    })),
  }
}

function connectorDrawing(connector: FoldConnector): FoldConnectorDrawing {
  return {
    cx: rounded(connector.x),
    cy: rounded(connector.y),
    r: CONNECTOR_RADIUS,
    letter: {
      x: rounded(connector.x),
      y: rounded(connector.y + EDGE_FONT_SIZE / 3),
      fontSize: EDGE_FONT_SIZE,
      anchor: "middle",
      sub: false,
      text: connector.letter,
    },
  }
}

function boxDrawing(box: FoldBox): FoldBoxDrawing {
  const rx = box.shape === "round" ? box.height / 2 : box.shape === "decision" ? 2 : 6
  const textHeight = box.lines.length * LABEL_LINE_HEIGHT + box.notes.length * NOTE_LINE_HEIGHT
  const top = box.y + (box.height - textHeight) / 2
  const cx = box.x + box.width / 2
  const notesTop = top + box.lines.length * LABEL_LINE_HEIGHT
  return {
    body:
      box.shape === "decision"
        ? { kind: "polygon", points: decisionPoints(box) }
        : {
            kind: "rect",
            x: rounded(box.x),
            y: rounded(box.y),
            width: rounded(box.width),
            height: rounded(box.height),
            rx: rounded(rx),
          },
    tone: box.tone === "none" ? undefined : box.tone,
    change: box.change === "unchanged" ? undefined : box.change,
    texts: [
      ...box.lines.map((line, index): FoldText => ({
        x: rounded(cx),
        y: rounded(top + (index + 0.75) * LABEL_LINE_HEIGHT),
        fontSize: LABEL_FONT_SIZE,
        anchor: "middle",
        sub: false,
        text: line,
      })),
      ...box.notes.map((line, index): FoldText => ({
        x: rounded(cx),
        y: rounded(notesTop + (index + 0.75) * NOTE_LINE_HEIGHT),
        fontSize: NOTE_FONT_SIZE,
        anchor: "middle",
        sub: true,
        text: line,
      })),
    ],
  }
}

function pathDrawing(path: FoldPath): FoldPathDrawing {
  return {
    points: path.points.map(([x, y]) => `${rounded(x)},${rounded(y)}`).join(" "),
    returns: path.returns,
    tone: path.tone === "none" ? undefined : path.tone,
    change: path.change === "unchanged" ? undefined : path.change,
    dash: graphDashOf(path),
    markerId: pathMarker(path).id,
    labels: path.label.map((line, index): FoldText => ({
      x: rounded(path.labelX),
      y: rounded(path.labelY + index * EDGE_LINE_HEIGHT),
      fontSize: EDGE_FONT_SIZE,
      anchor: path.labelAnchor,
      sub: true,
      text: line,
    })),
  }
}

/** 線の色を決める順（変更の印、戻り道、色の目印）にそろえて、矢じりを1つに決める。 */
function pathMarker({ change, returns, tone }: FoldPath): ArrowMarker {
  if (change !== "unchanged") {
    return arrowMarkerOf({ head: change })
  }
  if (returns) {
    return arrowMarkerOf({ head: "return" })
  }
  return arrowMarkerOf({ tone: tone === "none" ? undefined : tone })
}

/** 分岐の箱は左右の端を尖らせた六角形（字の入る幅を菱形より広く取れる）。 */
function decisionPoints(box: FoldBox): string {
  const inset = Math.min(16, box.height / 2)
  const right = box.x + box.width
  const middle = box.y + box.height / 2
  const bottom = box.y + box.height
  return [
    [box.x + inset, box.y],
    [right - inset, box.y],
    [right, middle],
    [right - inset, bottom],
    [box.x + inset, bottom],
    [box.x, middle],
  ]
    .map(([x = 0, y = 0]) => `${rounded(x)},${rounded(y)}`)
    .join(" ")
}

function rounded(value: number): number {
  return Math.round(value * 10) / 10
}
