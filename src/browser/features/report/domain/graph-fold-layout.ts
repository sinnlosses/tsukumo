// 帯の配置の座標を、帯の切り方と箱の寸法を1つ決めて組む。
// 帯ごとに主経路を1行で左から右へ並べ、帯の切れ目を同じ文字の結合子の対でつなぎ、戻り道は戻り先の帯の下の隙間を通す。

import { range, sortBy, uniqueBy } from "remeda"

import type { GraphSourceEdge, GraphSourceReading } from "../../../../shared/report/graph-source.ts"
import {
  BAND_LINE_HEIGHT,
  BAND_TEXT_INSET,
  CONNECTOR_RADIUS,
  EDGE_FONT_SIZE,
  EDGE_LINE_HEIGHT,
  emptyBox,
  type FoldBand,
  type FoldBandLook,
  type FoldBox,
  type FoldConnector,
  type FoldMetrics,
  type FoldPath,
  type GraphFoldFigure,
} from "./graph-fold-figure.ts"
import { withLabelRoom } from "./graph-fold-label-room.ts"
import { textWidth, wrapped } from "./graph-fold-text.ts"
import { groupGrounds } from "./report-graph-markdown.ts"

/** 主経路の位置ごとの列。先頭が主経路の段、その下に主経路に無いノードを書いた順に積む（ノードの添字）。 */
export type FoldColumn = readonly [number, ...number[]]

export type FoldLink =
  /** 列 `column` から `column + 1` へ。 */
  | { readonly kind: "forward"; readonly edge: GraphSourceEdge; readonly column: number }
  /** 同じ列で隣り合う箱どうしの戻り道。 */
  | { readonly kind: "stacked-return"; readonly edge: GraphSourceEdge }
  /** 戻り先の帯の下の隙間を通る戻り道。 */
  | { readonly kind: "return"; readonly edge: GraphSourceEdge }

export type FoldPlacement = {
  readonly columns: readonly FoldColumn[]
  readonly links: readonly FoldLink[]
}

/** 主経路の位置の範囲 [start, end) と、名前を取る群（`groups` の添字）。 */
export type FoldBandSpan = {
  readonly start: number
  readonly end: number
  readonly group?: number
}

/** ノードの列と、列の中の積みの段（0 が主経路）。 */
export type FoldSlot = {
  readonly column: number
  readonly depth: number
}

/** 列のあいだのラベルの左右に空ける幅。 */
export const GAP_LABEL_INSET = 3
/** 分岐と合流の線を、箱の脇で曲げる位置までの幅。 */
export const BEND = 8

const MARGIN = 4
/** 群の名前を折る幅。 */
const NAME_WIDTH = 48
const BAND_PAD_Y = 6
/** 何も通らない帯のあいだの隙間。 */
const BAND_GAP = 10
const GAP_PAD = 4
/** 戻り道の通り道どうしの間。通り道の上にラベルが1行入る。 */
const TRACK_GAP = 18
/** 受ける側の結合子の区画の幅と、区画の右端（最初の列の左端）から丸の中心まで。 */
const RECEIVE_ZONE = 32
const RECEIVE_CENTER = 22
/** 送る側の結合子の区画の幅と、帯の最後の箱の右端から丸の中心まで。 */
const SEND_ZONE = 34
const SEND_CENTER = 22
/** 線の上のラベルの基線から線までと、字の上端から基線まで。 */
const LABEL_LIFT = 6
const LABEL_ASCENT = 10
/** 同じ列に積んだ箱のあいだの下限。 */
const STACK_GAP = 18
/** 縦の線の横に置くラベルの幅の上限。 */
const SIDE_LABEL_MAX = 200

type BandShape = {
  readonly rowHeights: readonly number[]
  /** 主経路の行の上端から、積みの段ごとの行の上端まで。 */
  readonly rowOffsets: readonly number[]
  /** 主経路の行の上端より上に要る高さと、下に要る高さ。 */
  readonly above: number
  readonly below: number
}

type ReturnRoute = {
  readonly edge: GraphSourceEdge
  readonly source: FoldSlot
  readonly target: FoldSlot
  readonly sourceBand: number
  readonly targetBand: number
}

export function slotsOf(columns: readonly FoldColumn[]): ReadonlyMap<number, FoldSlot> {
  return new Map(
    columns.flatMap((stack, column) =>
      stack.map((at, depth): readonly [number, FoldSlot] => [at, { column, depth }]),
    ),
  )
}

export function bandIndexOf(spans: readonly FoldBandSpan[], column: number): number {
  return Math.max(
    0,
    spans.findIndex((span) => column >= span.start && column < span.end),
  )
}

/** 帯ごとに主経路を1行に置き、主経路に無いノードを列の下に積んだ座標。 */
export function laidOut(
  reading: GraphSourceReading,
  placement: FoldPlacement,
  spans: readonly FoldBandSpan[],
  metrics: FoldMetrics,
): GraphFoldFigure {
  const { nodes, groups } = reading
  const { columns, links } = placement
  const { boxWidth, gap, heights } = metrics
  const slots = slotsOf(columns)
  const slotOf = (at: number): FoldSlot => slots.get(at) ?? { column: 0, depth: 0 }
  const bandOf = (column: number): number => bandIndexOf(spans, column)
  const lastBand = spans.length - 1
  const isCut = (column: number): boolean => bandOf(column) !== bandOf(column + 1)
  const forwards = links.flatMap((link) => (link.kind === "forward" ? [link] : []))
  const isSide = (edge: GraphSourceEdge): boolean =>
    slotOf(edge.from).depth > 0 || slotOf(edge.to).depth > 0
  const gapLabel = (edge: GraphSourceEdge): readonly string[] =>
    wrapped(edge.label, EDGE_FONT_SIZE, gap - GAP_LABEL_INSET * 2 - (isSide(edge) ? BEND : 0))
  const inBand = forwards.filter((link) => !isCut(link.column))

  const nameLines = spans.map((span) =>
    span.group === undefined
      ? []
      : wrapped(groups[span.group]?.name ?? "", EDGE_FONT_SIZE, NAME_WIDTH),
  )
  const headerWidth = Math.max(
    ...spans.map((_, band) =>
      Math.max(
        textWidth(String(band + 1), EDGE_FONT_SIZE),
        ...(nameLines[band] ?? []).map((line) => textWidth(line, EDGE_FONT_SIZE)),
      ),
    ),
  )
  const left =
    MARGIN + BAND_TEXT_INSET * 2 + Math.ceil(headerWidth) + (lastBand > 0 ? RECEIVE_ZONE : 0)
  const columnX = (column: number): number =>
    left + (column - (spans[bandOf(column)]?.start ?? 0)) * (boxWidth + gap)
  const widest = Math.max(...spans.map((span) => span.end - span.start))
  const width =
    left + widest * boxWidth + (widest - 1) * gap + (lastBand > 0 ? SEND_ZONE : 0) + MARGIN

  const shapes = spans.map((span, band): BandShape => {
    const stacks = columns.slice(span.start, span.end)
    const depth = Math.max(...stacks.map((stack) => stack.length))
    const rowHeights = range(0, depth).map((row) =>
      Math.max(
        0,
        ...stacks.flatMap((stack) => {
          const at = stack[row]
          return at === undefined ? [] : [heights[at] ?? 0]
        }),
      ),
    )
    const linesAt = (row: number): number =>
      Math.max(
        0,
        ...inBand.flatMap((link) =>
          bandOf(link.column) === band &&
          Math.max(slotOf(link.edge.from).depth, slotOf(link.edge.to).depth) === row
            ? [gapLabel(link.edge).length]
            : [],
        ),
      )
    const rowOffsets = rowHeights.reduce<readonly number[]>(
      (offsets, rowHeight, row) =>
        row === 0
          ? [0]
          : [
              ...offsets,
              (offsets.at(-1) ?? 0) +
                (rowHeights[row - 1] ?? 0) +
                Math.max(STACK_GAP, labelRise(linesAt(row)) + 2 - rowHeight / 2),
            ],
      [],
    )
    const mainHalf = (rowHeights[0] ?? 0) / 2
    const headerHalf = ((1 + (nameLines[band]?.length ?? 0)) * BAND_LINE_HEIGHT) / 2
    return {
      rowHeights,
      rowOffsets,
      above: Math.max(0, labelRise(linesAt(0)) - mainHalf, headerHalf - mainHalf),
      below: Math.max((rowOffsets.at(-1) ?? 0) + (rowHeights.at(-1) ?? 0), mainHalf + headerHalf),
    }
  })

  const cutLabels = spans.map((span, band) => {
    if (band === lastBand) {
      return []
    }
    const label = forwards.find((link) => link.column === span.end - 1)?.edge.label ?? ""
    return wrapped(label, EDGE_FONT_SIZE, boxWidth + gap)
  })

  const routes = links.flatMap((link): ReturnRoute[] => {
    if (link.kind !== "return") {
      return []
    }
    const source = slotOf(link.edge.from)
    const target = slotOf(link.edge.to)
    return [
      {
        edge: link.edge,
        source,
        target,
        sourceBand: bandOf(source.column),
        targetBand: bandOf(target.column),
      },
    ]
  })
  const reach = (route: ReturnRoute): number =>
    Math.abs(columnX(route.source.column) - columnX(route.target.column))
  // 隙間の中は上から、同じ帯から来る戻り道（横の短いものほど帯に近い）、下の帯から来る戻り道（短いものほど下の帯に近い）。
  const tracks = spans.map((_, band) => [
    ...sortBy(
      routes.filter((route) => route.targetBand === band && route.sourceBand === band),
      reach,
    ),
    ...sortBy(
      routes.filter((route) => route.targetBand === band && route.sourceBand !== band),
      [reach, "desc"],
    ),
  ])

  const bandTops: number[] = []
  const rowTops: number[] = []
  const bandBottoms: number[] = []
  let y = MARGIN
  for (const [band, shape] of shapes.entries()) {
    bandTops.push(y)
    const rowTop = y + BAND_PAD_Y + shape.above
    rowTops.push(rowTop)
    const bottom = rowTop + shape.below + BAND_PAD_Y
    bandBottoms.push(bottom)
    const inner =
      (cutLabels[band]?.length ?? 0) * EDGE_LINE_HEIGHT + (tracks[band]?.length ?? 0) * TRACK_GAP
    y =
      band === lastBand
        ? bottom + (inner === 0 ? 0 : inner + GAP_PAD * 2)
        : bottom + Math.max(BAND_GAP, inner + GAP_PAD * 2)
  }
  const height = y + MARGIN
  const rowY = (band: number): number =>
    (rowTops[band] ?? 0) + (shapes[band]?.rowHeights[0] ?? 0) / 2

  const boxes = nodes.map((node, at): FoldBox => {
    const { column, depth } = slotOf(at)
    const band = bandOf(column)
    const shape = shapes[band]
    const rowHeight = shape?.rowHeights[depth] ?? 0
    const boxHeight = heights[at] ?? 0
    return {
      node: at,
      x: columnX(column),
      y: (rowTops[band] ?? 0) + (shape?.rowOffsets[depth] ?? 0) + (rowHeight - boxHeight) / 2,
      width: boxWidth,
      height: boxHeight,
      shape: node.shape,
      tone: node.tone,
      change: node.change,
      lines: metrics.lines[at] ?? [node.name],
      notes: metrics.notes[at] ?? [],
    }
  })
  const boxOf = (at: number): FoldBox => boxes[at] ?? emptyBox

  const grounds = groupGrounds(groups)
  const bands = spans.map((span, band): FoldBand => {
    const group = span.group === undefined ? undefined : groups[span.group]
    const look: FoldBandLook =
      span.group === undefined || group === undefined
        ? { kind: "plain" }
        : group.tone === "none"
          ? { kind: "ground", ground: grounds[span.group] ?? 1 }
          : { kind: "tone", tone: group.tone }
    return {
      x: MARGIN,
      y: bandTops[band] ?? 0,
      width: width - MARGIN * 2,
      height: (bandBottoms[band] ?? 0) - (bandTops[band] ?? 0),
      rowY: rowY(band),
      number: band + 1,
      nameLines: nameLines[band] ?? [],
      look,
    }
  })

  const sendCenterOf = (band: number): number =>
    columnX((spans[band]?.end ?? 1) - 1) + boxWidth + SEND_CENTER
  const receiveCenter = left - RECEIVE_CENTER
  const connectors = spans.slice(0, -1).flatMap((_, band): FoldConnector[] => {
    const letter = String.fromCodePoint("A".charCodeAt(0) + band)
    return [
      { letter, x: sendCenterOf(band), y: rowY(band), end: "send" },
      { letter, x: receiveCenter, y: rowY(band + 1), end: "receive" },
    ]
  })

  const inBandPaths = inBand.map((link): FoldPath => {
    const { edge } = link
    const source = boxOf(edge.from)
    const target = boxOf(edge.to)
    const label = gapLabel(edge)
    const sx = source.x + source.width
    const sy = middleY(source)
    const ty = middleY(target)
    if (slotOf(edge.to).depth > 0) {
      const bendX = sx + BEND
      return {
        ...edgeLook(edge),
        points: [
          [sx, sy],
          [bendX, sy],
          [bendX, ty],
          [target.x, ty],
        ],
        label,
        labelX: target.x - GAP_LABEL_INSET,
        labelY: ty - LABEL_LIFT - (label.length - 1) * EDGE_LINE_HEIGHT,
        labelAnchor: "end",
      }
    }
    if (slotOf(edge.from).depth > 0) {
      const bendX = target.x - BEND
      return {
        ...edgeLook(edge),
        points: [
          [sx, sy],
          [bendX, sy],
          [bendX, ty],
          [target.x, ty],
        ],
        label,
        labelX: sx + GAP_LABEL_INSET,
        labelY: sy - LABEL_LIFT - (label.length - 1) * EDGE_LINE_HEIGHT,
        labelAnchor: "start",
      }
    }
    return {
      ...edgeLook(edge),
      points: [
        [sx, sy],
        [target.x, ty],
      ],
      label,
      labelX: (sx + target.x) / 2,
      labelY: sy - LABEL_LIFT - (label.length - 1) * EDGE_LINE_HEIGHT,
      labelAnchor: "middle",
    }
  })

  const cutPaths = spans.slice(0, -1).flatMap((span, band): FoldPath[] => {
    const crossing = forwards.filter((link) => link.column === span.end - 1)
    const sendX = sendCenterOf(band) - CONNECTOR_RADIUS
    const sendY = rowY(band)
    const receiveX = receiveCenter + CONNECTOR_RADIUS
    const receiveY = rowY(band + 1)
    const sendPaths = uniqueBy(crossing, (link) => link.edge.from).map(({ edge }): FoldPath => {
      const source = boxOf(edge.from)
      const sx = source.x + source.width
      const sy = middleY(source)
      const onMain = slotOf(edge.from).depth === 0
      return {
        ...edgeLook(edge),
        points: onMain
          ? [
              [sx, sy],
              [sendX, sendY],
            ]
          : [
              [sx, sy],
              [sendX - BEND, sy],
              [sendX - BEND, sendY],
              [sendX, sendY],
            ],
        label: onMain ? (cutLabels[band] ?? []) : [],
        labelX: sendX + CONNECTOR_RADIUS * 2,
        labelY: (bandBottoms[band] ?? 0) + GAP_PAD + LABEL_ASCENT,
        labelAnchor: "end",
      }
    })
    const receivePaths = uniqueBy(crossing, (link) => link.edge.to).map(({ edge }): FoldPath => {
      const target = boxOf(edge.to)
      const ty = middleY(target)
      return {
        ...edgeLook(edge),
        points:
          slotOf(edge.to).depth === 0
            ? [
                [receiveX, receiveY],
                [target.x, ty],
              ]
            : [
                [receiveX, receiveY],
                [receiveX + BEND, receiveY],
                [receiveX + BEND, ty],
                [target.x, ty],
              ],
        label: [],
        labelX: receiveX,
        labelY: receiveY,
        labelAnchor: "start",
      }
    })
    return [...sendPaths, ...receivePaths]
  })

  const stacked = links.flatMap((link) => (link.kind === "stacked-return" ? [link.edge] : []))
  const stackedPaths = stacked.map((edge): FoldPath => {
    const downward = slotOf(edge.to).depth > slotOf(edge.from).depth
    const upper = boxOf(downward ? edge.from : edge.to)
    const lower = boxOf(downward ? edge.to : edge.from)
    const sharing = stacked.filter((other) => pairKey(other) === pairKey(edge))
    const x = upper.x + upper.width * spread(sharing.indexOf(edge), sharing.length)
    const top = upper.y + upper.height
    const bottom = lower.y
    const label = wrapped(edge.label, EDGE_FONT_SIZE, SIDE_LABEL_MAX)
    return {
      ...edgeLook(edge),
      points: downward
        ? [
            [x, top],
            [x, bottom],
          ]
        : [
            [x, bottom],
            [x, top],
          ],
      label,
      labelX: x + 6,
      labelY: (top + bottom) / 2 + 4 - ((label.length - 1) * EDGE_LINE_HEIGHT) / 2,
      labelAnchor: "start",
    }
  })

  // 同じ箱の同じ辺に出入りする戻り道は、相手の箱が左にあるものほど左の口にする（口の並びで線が交わらない）。
  const centerX = (at: number): number => boxOf(at).x + boxWidth / 2
  const ends = routes.flatMap((route) => [
    {
      route,
      at: route.edge.from,
      side: route.sourceBand === route.targetBand ? "bottom" : "top",
      toward: centerX(route.edge.to),
    },
    { route, at: route.edge.to, side: "bottom", toward: centerX(route.edge.from) },
  ])
  const attachX = (route: ReturnRoute, at: number): number => {
    const end = ends.find((candidate) => candidate.route === route && candidate.at === at)
    const sharing = sortBy(
      ends.filter((other) => other.at === at && other.side === end?.side),
      (other) => other.toward,
    )
    return (
      boxOf(at).x +
      boxWidth *
        spread(
          sharing.findIndex((other) => other === end),
          sharing.length,
        )
    )
  }
  const returnPaths = tracks.flatMap((routesInGap, band) =>
    routesInGap.map((route, index): FoldPath => {
      const source = boxOf(route.edge.from)
      const target = boxOf(route.edge.to)
      const fromBelow = route.sourceBand !== route.targetBand
      const sx = attachX(route, route.edge.from)
      const tx = attachX(route, route.edge.to)
      const sy = fromBelow ? source.y : source.y + source.height
      const trackY =
        (bandBottoms[band] ?? 0) +
        GAP_PAD +
        (cutLabels[band]?.length ?? 0) * EDGE_LINE_HEIGHT +
        (index + 1) * TRACK_GAP
      const label = route.edge.label === "" ? [] : [route.edge.label]
      const labelWidth = textWidth(route.edge.label, EDGE_FONT_SIZE)
      const roomy = Math.abs(sx - tx) >= labelWidth + 12
      return {
        ...edgeLook(route.edge),
        points: [
          [sx, sy],
          [sx, trackY],
          [tx, trackY],
          [tx, target.y + target.height],
        ],
        label,
        labelX: roomy ? (sx + tx) / 2 : Math.max(sx, tx) + 6,
        labelY: trackY - 4,
        labelAnchor: roomy ? "middle" : "start",
      }
    }),
  )

  return withLabelRoom({
    width,
    height,
    bands,
    connectors,
    boxes,
    paths: [...inBandPaths, ...cutPaths, ...stackedPaths, ...returnPaths],
  })
}

function pairKey(edge: GraphSourceEdge): string {
  return [edge.from, edge.to].toSorted((a, b) => a - b).join(":")
}

/** `count` 本の線を箱の辺に等しい間隔で並べたときの、`index` 本目の位置（辺の長さの割合）。 */
function spread(index: number, count: number): number {
  return (index + 1) / (count + 1)
}

/** 線の上に `lines` 行のラベルを置くとき、線から字の上端までの高さ。 */
function labelRise(lines: number): number {
  return lines === 0 ? 0 : LABEL_LIFT + (lines - 1) * EDGE_LINE_HEIGHT + LABEL_ASCENT
}

function middleY(box: FoldBox): number {
  return box.y + box.height / 2
}

function edgeLook(edge: GraphSourceEdge): Pick<FoldPath, "returns" | "dashed" | "tone" | "change"> {
  return { returns: edge.returns, dashed: edge.dashed, tone: edge.tone, change: edge.change }
}
