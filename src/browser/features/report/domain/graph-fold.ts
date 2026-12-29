// 主経路が長い `graph` を、段の帯に並べる配置に回すかを決め、帯の切り方と箱の寸法を選ぶ。
// 置けない図は `undefined` を返し、呼ぶ側が mermaid の flowchart に回す。

import { range } from "remeda"

import {
  readGraphSource,
  type GraphSourceEdge,
  type GraphSourceReading,
} from "../../../../shared/report/graph-source.ts"
import {
  EDGE_FONT_SIZE,
  LABEL_FONT_SIZE,
  LABEL_LINE_HEIGHT,
  NOTE_FONT_SIZE,
  NOTE_LINE_HEIGHT,
  type FoldMetrics,
  type GraphFoldFigure,
} from "./graph-fold-figure.ts"
import {
  BEND,
  bandIndexOf,
  GAP_LABEL_INSET,
  laidOut,
  slotsOf,
  type FoldBandSpan,
  type FoldColumn,
  type FoldLink,
  type FoldPlacement,
  type FoldSlot,
} from "./graph-fold-layout.ts"
import {
  fullWidthPieces,
  textWidth,
  widestFullWidthPieceWidth,
  wrapped,
} from "./graph-fold-text.ts"

/** 主経路のノードがこの数以上の図だけを帯に並べる。少ない図は mermaid のままのほうが読める。 */
const FOLD_MIN_MAIN_NODES = 6

/**
 * 1440x900 のビューポートで図に使える寸法（レポートの節の幅と、`--report-figure-max` の高さ）。
 * 撮った画の実測から少し引いた値。
 */
const FIT_WIDTH = 740
const FIT_HEIGHT = 430

/** viewBox の幅の上限。これより広くなる候補は採らない。 */
const FOLD_MAX_WIDTH = 1000

const BOX_PADDING_X = 8
const BOX_PADDING_Y = 8
const BOX_MIN_WIDTH = 80
/** 箱の字の幅の候補（広い順）。112 は 14px の全角8字、104 は全角7字が折れない幅。 */
const BOX_TEXT_WIDTHS = [240, 180, 120, 112, 104, 96, 84, 72]
/** 列のあいだのラベルの行数の候補。 */
const LABEL_ROWS = [1, 2]
/** 1つの帯に並べる段の上限の候補。 */
const BAND_CAPACITIES = [6, 5, 4, 3]
/** 群の無い帯の段の数の下限。 */
const BAND_MIN_STEPS = 3
const COLUMN_GAP_MIN = 40
const COLUMN_GAP_MAX = 132
/** 結合子の文字（A〜Z）。切れ目がこれより多い候補は採らない。 */
const CONNECTOR_LETTERS = 26

/** 主経路が `minMainNodes` 以上で、置ける図の座標。当たらなければ `undefined`。`fitWidth` は図を収める器の幅。 */
export function graphFoldFigure(
  source: string,
  minMainNodes: number = FOLD_MIN_MAIN_NODES,
  fitWidth: number = FIT_WIDTH,
): GraphFoldFigure | undefined {
  const reading = readGraphSource(source)
  const main = mainPathOf(reading)
  if (
    reading.groups.some((group) => group.inner.length > 0) ||
    main === undefined ||
    main.length < minMainNodes ||
    reading.groups.some((group) => group.nodes.every((at) => !main.includes(at)))
  ) {
    return undefined
  }
  const placement = placementOf(reading, main)
  if (placement === undefined) {
    return undefined
  }
  // 候補は箱の字の幅・ラベルの行数・段の上限の順に優先する。縮尺が同じなら先の候補を採る。
  const candidates = BOX_TEXT_WIDTHS.flatMap((textLimit) =>
    LABEL_ROWS.flatMap((labelRows) =>
      BAND_CAPACITIES.flatMap((capacity) => {
        const spans = bandSpansOf(reading, main, capacity)
        if (!acceptsBands(placement, spans)) {
          return []
        }
        const metrics = metricsOf(reading, placement, spans, textLimit, labelRows)
        const figure = laidOut(reading, placement, spans, metrics)
        return figure.width > FOLD_MAX_WIDTH || !keepsPieces(reading, figure) ? [] : [figure]
      }),
    ),
  )
  const scaleOf = (figure: GraphFoldFigure) => fitScale(figure, fitWidth)
  const bestScale = Math.max(0, ...candidates.map(scaleOf))
  return candidates.find((figure) => scaleOf(figure) === bestScale)
}

/** 箱の字の幅の候補の上限を越える片は、どの候補でも割れるので数えない。 */
function keepsWhole(text: string, fontSize: number, lines: readonly string[]): boolean {
  return fullWidthPieces(text).every(
    (piece) =>
      textWidth(piece, fontSize) > Math.max(...BOX_TEXT_WIDTHS) ||
      lines.some((line) => line.includes(piece)),
  )
}

/** 箱と辺の字で、全角の片がどれも1行に残っているか。 */
function keepsPieces(
  { nodes, edges }: GraphSourceReading,
  { boxes, paths }: GraphFoldFigure,
): boolean {
  const labelLines = paths.flatMap((path) => path.label)
  return (
    boxes.every(
      (box) =>
        keepsWhole(nodes[box.node]?.name ?? "", LABEL_FONT_SIZE, box.lines) &&
        keepsWhole(nodes[box.node]?.note ?? "", NOTE_FONT_SIZE, box.notes),
    ) && edges.every((edge) => keepsWhole(edge.label, EDGE_FONT_SIZE, labelLines))
  )
}

/** 図を器に縦横比を保って収めたときの縮尺。図は等倍より拡大しないので、1 を上限にする。 */
function fitScale({ width, height }: GraphFoldFigure, fitWidth: number): number {
  return Math.min(1, fitWidth / width, FIT_HEIGHT / height)
}

/**
 * 戻り道でないエッジで辿る最長の一本道（ノードの添字の並び）。戻り道でないエッジが輪になっていれば `undefined`。
 * 同じ長さなら、先に書いたノードを採る。
 */
function mainPathOf({ nodes, edges }: GraphSourceReading): readonly number[] | undefined {
  const forward = edges.filter((edge) => !edge.returns && edge.from !== edge.to)
  const indegree = nodes.map((_, at) => forward.filter((edge) => edge.to === at).length)
  const order: number[] = []
  const ready = nodes.flatMap((_, at) => (indegree[at] === 0 ? [at] : []))
  const remaining = [...indegree]
  while (ready.length > 0) {
    const at = ready.shift()
    if (at === undefined) {
      break
    }
    order.push(at)
    for (const edge of forward.filter((e) => e.from === at)) {
      const left = (remaining[edge.to] ?? 0) - 1
      remaining[edge.to] = left
      if (left === 0) {
        ready.push(edge.to)
        ready.sort((a, b) => a - b)
      }
    }
  }
  if (order.length !== nodes.length) {
    return undefined
  }
  const length = nodes.map(() => 1)
  const previous = nodes.map(() => -1)
  for (const at of order) {
    for (const edge of forward.filter((e) => e.from === at)) {
      const candidate = (length[at] ?? 1) + 1
      const current = length[edge.to] ?? 1
      const earlier = previous[edge.to] ?? -1
      if (candidate > current || (candidate === current && earlier >= 0 && at < earlier)) {
        length[edge.to] = candidate
        previous[edge.to] = at
      }
    }
  }
  const longest = Math.max(...length)
  const end = length.indexOf(longest)
  const path: number[] = []
  for (let at = end; at >= 0; at = previous[at] ?? -1) {
    path.unshift(at)
  }
  return path
}

/**
 * 主経路の段の列に主経路に無いノードを積み、エッジを線の種類に分ける。帯の切り方に依らず置けない図は `undefined`。
 * 落とすのは、主経路に無いノードどうしのエッジ・どこにもつながらないノード・段を飛ばす前向きのエッジ・
 * 同じ列のあいだの分岐と合流の重なり・同じ列で隣り合わない箱どうしの戻り道・戻り先の下に箱が積まれた戻り道・同じノードへ戻るエッジ。
 */
function placementOf(
  { nodes, edges }: GraphSourceReading,
  main: readonly number[],
): FoldPlacement | undefined {
  const positionOf = new Map(main.map((at, position) => [at, position]))
  const sides = nodes.flatMap((_, at) =>
    positionOf.has(at) ? [] : [[at, sideColumnOf(at, edges, positionOf)] as const],
  )
  if (sides.some(([, column]) => column === undefined || column < 0 || column >= main.length)) {
    return undefined
  }
  const columns = main.map((at, position): FoldColumn => [
    at,
    ...sides.flatMap(([side, column]) => (column === position ? [side] : [])),
  ])
  const slots = slotsOf(columns)
  const links = edges.map((edge) => linkOf(edge, slots, columns))
  const placed = links.filter((link) => link !== undefined)
  if (placed.length !== links.length) {
    return undefined
  }
  const stacked = (at: number): boolean => (slots.get(at)?.depth ?? 0) > 0
  const meets = range(0, main.length - 1).some((column) => {
    const crossing = placed.flatMap((link) =>
      link.kind === "forward" && link.column === column ? [link.edge] : [],
    )
    return crossing.some((edge) => stacked(edge.to)) && crossing.some((edge) => stacked(edge.from))
  })
  return meets ? undefined : { columns, links: placed }
}

/**
 * 主経路に無いノードを積む列。前向きに入るなら入る元の最も右の段の次、入らず出るなら出る先の最も左の段の前、
 * 戻り道だけなら最初に書いたエッジの相手の段。主経路に無いノードとつながるか、どこにもつながらなければ `undefined`。
 */
function sideColumnOf(
  at: number,
  edges: readonly GraphSourceEdge[],
  positionOf: ReadonlyMap<number, number>,
): number | undefined {
  const touching = edges.filter((edge) => edge.from === at || edge.to === at)
  const partners = touching.map((edge) => positionOf.get(edge.from === at ? edge.to : edge.from))
  const [first] = partners
  if (first === undefined || partners.some((partner) => partner === undefined)) {
    return undefined
  }
  const into = touching.flatMap((edge) =>
    !edge.returns && edge.to === at ? [positionOf.get(edge.from) ?? 0] : [],
  )
  const outOf = touching.flatMap((edge) =>
    !edge.returns && edge.from === at ? [positionOf.get(edge.to) ?? 0] : [],
  )
  if (into.length > 0) {
    return Math.max(...into) + 1
  }
  return outOf.length > 0 ? Math.min(...outOf) - 1 : first
}

function linkOf(
  edge: GraphSourceEdge,
  slots: ReadonlyMap<number, FoldSlot>,
  columns: readonly FoldColumn[],
): FoldLink | undefined {
  const from = slots.get(edge.from)
  const to = slots.get(edge.to)
  if (from === undefined || to === undefined || edge.from === edge.to) {
    return undefined
  }
  if (!edge.returns) {
    return to.column === from.column + 1
      ? { kind: "forward", edge, column: from.column }
      : undefined
  }
  if (from.column === to.column) {
    return Math.abs(from.depth - to.depth) === 1 ? { kind: "stacked-return", edge } : undefined
  }
  return to.depth === (columns[to.column]?.length ?? 0) - 1 ? { kind: "return", edge } : undefined
}

/**
 * 主経路を、同じ群（または群なし）の続きの区間に分け、区間ごとに段の上限で均等に帯へ割る（前の帯ほど1段多い）。
 * 群の無い区間は、帯が `BAND_MIN_STEPS` を割らないよう本数を抑える。
 */
function bandSpansOf(
  { groups }: GraphSourceReading,
  main: readonly number[],
  capacity: number,
): readonly FoldBandSpan[] {
  const groupAt = main.map((at) => groups.findIndex((group) => group.nodes.includes(at)))
  const runs: { start: number; end: number; group: number }[] = []
  for (const [position, group] of groupAt.entries()) {
    const last = runs.at(-1)
    if (last !== undefined && last.group === group) {
      last.end = position + 1
    } else {
      runs.push({ start: position, end: position + 1, group })
    }
  }
  return runs.flatMap(({ start, end, group }) => {
    const length = end - start
    const wanted = Math.ceil(length / capacity)
    const count =
      group < 0 ? Math.min(wanted, Math.max(1, Math.floor(length / BAND_MIN_STEPS))) : wanted
    const base = Math.floor(length / count)
    const extra = length % count
    return range(0, count).map((index): FoldBandSpan => {
      const from = start + index * base + Math.min(index, extra)
      const to = from + base + (index < extra ? 1 : 0)
      return group < 0 ? { start: from, end: to } : { start: from, end: to, group }
    })
  })
}

/**
 * 帯の切り方ごとに置けるか。切れ目を渡るエッジのラベルが2種類以上・切れ目が文字の数を超える・
 * 2つ以上の帯をまたぐか前の帯から後の帯へ向かう戻り道・出口が積んだ箱で塞がれた戻り道のある切り方は採らない。
 */
function acceptsBands({ columns, links }: FoldPlacement, spans: readonly FoldBandSpan[]): boolean {
  if (spans.length - 1 > CONNECTOR_LETTERS) {
    return false
  }
  const slots = slotsOf(columns)
  const cuts = spans.slice(1).map((span) => span.start - 1)
  const labelsAgree = cuts.every(
    (cut) =>
      new Set(
        links.flatMap((link) =>
          link.kind === "forward" && link.column === cut ? [link.edge.label] : [],
        ),
      ).size <= 1,
  )
  return (
    labelsAgree &&
    links.every((link) => {
      if (link.kind !== "return") {
        return true
      }
      const source = slots.get(link.edge.from) ?? { column: 0, depth: 0 }
      const target = slots.get(link.edge.to) ?? { column: 0, depth: 0 }
      const climb = bandIndexOf(spans, source.column) - bandIndexOf(spans, target.column)
      const bottom = (columns[source.column]?.length ?? 0) - 1
      return (climb === 0 && source.depth === bottom) || (climb === 1 && source.depth === 0)
    })
  )
}

function metricsOf(
  { nodes }: GraphSourceReading,
  placement: FoldPlacement,
  spans: readonly FoldBandSpan[],
  textLimit: number,
  labelRows: number,
): FoldMetrics {
  const widest = Math.max(
    ...nodes.map((node) =>
      Math.max(textWidth(node.name, LABEL_FONT_SIZE), textWidth(node.note, NOTE_FONT_SIZE)),
    ),
  )
  const textMax = Math.min(widest, textLimit)
  const lines = nodes.map((node) => wrapped(node.name, LABEL_FONT_SIZE, textMax))
  const notes = nodes.map((node) =>
    node.note === "" ? [] : wrapped(node.note, NOTE_FONT_SIZE, textMax),
  )
  const heights = nodes.map(
    (_, at) =>
      BOX_PADDING_Y * 2 +
      (lines[at]?.length ?? 1) * LABEL_LINE_HEIGHT +
      (notes[at]?.length ?? 0) * NOTE_LINE_HEIGHT,
  )
  // 列のあいだに入るのは帯の中の前向きのエッジのラベル。切れ目のエッジのラベルは結合子の下に置く。
  const cuts = new Set(spans.slice(1).map((span) => span.start - 1))
  const onMain = new Set(placement.columns.map(([head]) => head))
  const labelWidest = Math.max(
    0,
    ...placement.links.flatMap((link) =>
      link.kind === "forward" && !cuts.has(link.column)
        ? [
            widthInRows(link.edge.label, labelRows) +
              (onMain.has(link.edge.from) && onMain.has(link.edge.to) ? 0 : BEND),
          ]
        : [],
    ),
  )
  return {
    boxWidth: Math.max(BOX_MIN_WIDTH, Math.ceil(textMax) + BOX_PADDING_X * 2),
    gap: Math.min(
      COLUMN_GAP_MAX,
      Math.max(COLUMN_GAP_MIN, Math.ceil(labelWidest) + GAP_LABEL_INSET * 2),
    ),
    lines,
    notes,
    heights,
  }
}

/** ラベルを `rows` 行以内に、語を割らずに折れる最も狭い幅。 */
function widthInRows(label: string, rows: number): number {
  const whole = Math.ceil(textWidth(label, EDGE_FONT_SIZE))
  const piece = Math.ceil(widestFullWidthPieceWidth(label, EDGE_FONT_SIZE))
  const narrowest =
    range(Math.max(Math.ceil(whole / rows), piece), whole).find(
      (width) => wrapped(label, EDGE_FONT_SIZE, width).length <= rows,
    ) ?? whole
  // 行頭に来させない字は前の行に残るので、折った行は試した幅を越えることがある。
  return Math.ceil(
    Math.max(
      0,
      ...wrapped(label, EDGE_FONT_SIZE, narrowest).map((line) => textWidth(line, EDGE_FONT_SIZE)),
    ),
  )
}
