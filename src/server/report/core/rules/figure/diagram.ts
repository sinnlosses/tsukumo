// 図の部品（`mermaid`・`svg`・`graph`）の不具合の検出。
// 位置と字句の名前だけを持ち、書き手のソースの文字は持たない。

import { unique } from "remeda"

import { mermaidNotationLines, readGraphSource } from "../../../../../shared/report/graph-source.ts"
import {
  REPORT_MERMAID_KINDS,
  type ReportGraph,
} from "../../../../../shared/report/report-block-diagram.ts"
import {
  comparisonSidesOf,
  type ReportOutlineLeaf,
} from "../../../../../shared/report/report-outline.ts"

const MERMAID_KINDS: ReadonlySet<string> = new Set(REPORT_MERMAID_KINDS)

/** `Mermaid` の内容部品のソース。内容部品の出現順に並び、見比べの部品は左の側が先。 */
export function mermaidSourcesOfLeaves(leaves: readonly ReportOutlineLeaf[]): readonly string[] {
  return leaves.flatMap((leaf) =>
    leaf.component === "Mermaid"
      ? [leaf.source]
      : comparisonSidesOf(leaf).flatMap((side) => (side.kind === "mermaid" ? [side.source] : [])),
  )
}

export function unknownMermaidCount(leaves: readonly ReportOutlineLeaf[]): number {
  return mermaidSourcesOfLeaves(leaves).filter((source) => !MERMAID_KINDS.has(mermaidKind(source)))
    .length
}

/**
 * mermaid の図の種類（ソースの最初の語）。空行・`%%` の行（コメントと init の指定）と、先頭の `---` で囲んだ設定は飛ばす。
 * 中身が空なら空文字（規約の種類に無いので違反になる）。
 */
export function mermaidKind(source: string): string {
  const lines = source.split("\n").map((line) => line.trim())
  const afterFrontmatter =
    lines.find((line) => line !== "") === "---"
      ? lines.slice(lines.indexOf("---", lines.indexOf("---") + 1) + 1)
      : lines
  const first = afterFrontmatter.find((line) => line !== "" && !line.startsWith("%%"))
  return first?.split(/\s/)[0] ?? ""
}

/** `block` は `svg` の塊（見比べの部品の側を含む）の出現順の1始まり、`shape` は `shapes` の中の1始まり。 */
export type SvgFault = { readonly block: number; readonly shape: number }

/** `block` は `svg`（`graph`）の塊の出現順の1始まり、`tone` は凡例に無い色の目印。 */
export type ToneFault = { readonly block: number; readonly tone: string }

type SvgFigure = Pick<
  Extract<ReportOutlineLeaf, { readonly component: "Svg" }>,
  "width" | "height" | "shapes" | "legend"
>

export function svgFaultsInLeaves(leaves: readonly ReportOutlineLeaf[]): readonly SvgFault[] {
  return svgFiguresOfLeaves(leaves).flatMap((figure, figureIndex) =>
    figure.shapes.flatMap((shape, shapeIndex) =>
      isInsideSvg(shape, figure) ? [] : [{ block: figureIndex + 1, shape: shapeIndex + 1 }],
    ),
  )
}

export function svgToneFaultsInLeaves(leaves: readonly ReportOutlineLeaf[]): readonly ToneFault[] {
  return svgFiguresOfLeaves(leaves).flatMap((figure, figureIndex) => {
    const legended = new Set(figure.legend.map((entry) => entry.tone))
    const used = figure.shapes.flatMap((shape) =>
      (shape.kind === "rect" || shape.kind === "line") && shape.tone !== "none" ? [shape.tone] : [],
    )
    return unique(used)
      .filter((tone) => !legended.has(tone))
      .map((tone) => ({ block: figureIndex + 1, tone }))
  })
}

/** 凡例に無い `tone` の位置（何個目の部品のどの `tone` か）の並び。 */
export function toneFaultPositions(faults: readonly ToneFault[]): string {
  return faults.map((fault) => `${String(fault.block)}個目の ${fault.tone}`).join("、")
}

/** はみ出した図形の位置（何個目の部品の何番目の図形か）の並び。 */
export function svgFaultPositions(faults: readonly SvgFault[]): string {
  return faults
    .map((fault) => `${String(fault.block)}個目の ${String(fault.shape)} 番目`)
    .join("、")
}

/** `Graph` の内容部品と見比べの部品の `graph` の側。内容部品の出現順に並び、見比べの部品は左の側が先。 */
export function graphsOfLeaves(leaves: readonly ReportOutlineLeaf[]): readonly ReportGraph[] {
  return leaves.flatMap((leaf): readonly ReportGraph[] =>
    leaf.component === "Graph"
      ? [leaf]
      : comparisonSidesOf(leaf).flatMap((side) => (side.kind === "graph" ? [side] : [])),
  )
}

/** `block` は `graph`（見比べの部品の側を含む）の出現順の1始まり、`line` は `source` の1始まりの行。箱が1つも無いときは `line` が 0。 */
export type GraphFault = { readonly block: number; readonly line: number }

export function graphFaultsInLeaves(leaves: readonly ReportOutlineLeaf[]): readonly GraphFault[] {
  return graphsOfLeaves(leaves).flatMap((graph, graphIndex) => {
    const { nodes, brokenLines } = readGraphSource(graph.source)
    const block = graphIndex + 1
    return nodes.length === 0 && brokenLines.length === 0
      ? [{ block, line: 0 }]
      : brokenLines.map((line) => ({ block, line }))
  })
}

export function graphFaultPositions(faults: readonly GraphFault[]): string {
  return faults
    .map((fault) =>
      fault.line === 0
        ? `${String(fault.block)}個目は箱が1つも無い`
        : `${String(fault.block)}個目の ${String(fault.line)} 行目`,
    )
    .join("、")
}

/** mermaid の記法を読み替えて読んだ `graph` の `source` の行数（読み替えた行の合計）。 */
export function mermaidGraphNotationCount(leaves: readonly ReportOutlineLeaf[]): number {
  return graphsOfLeaves(leaves).reduce(
    (total, graph) => total + mermaidNotationLines(graph.source).length,
    0,
  )
}

export function graphToneFaultsInLeaves(
  leaves: readonly ReportOutlineLeaf[],
): readonly ToneFault[] {
  return graphsOfLeaves(leaves).flatMap((graph, graphIndex) => {
    const { nodes, edges, groups } = readGraphSource(graph.source)
    const legended = new Set(graph.legend.map((entry) => entry.tone))
    const used = [...nodes, ...edges, ...groups].map(({ tone }) => tone)
    return unique(used)
      .filter((tone) => tone !== "none" && !legended.has(tone))
      .map((tone) => ({ block: graphIndex + 1, tone }))
  })
}

function svgFiguresOfLeaves(leaves: readonly ReportOutlineLeaf[]): readonly SvgFigure[] {
  return leaves.flatMap((leaf): readonly SvgFigure[] =>
    leaf.component === "Svg"
      ? [leaf]
      : comparisonSidesOf(leaf).flatMap((side) => (side.kind === "svg" ? [side] : [])),
  )
}

function isInsideSvg(shape: SvgFigure["shapes"][number], { width, height }: SvgFigure): boolean {
  const inside = (x: number, y: number): boolean => x >= 0 && x <= width && y >= 0 && y <= height
  switch (shape.kind) {
    case "rect":
      return inside(shape.x, shape.y) && inside(shape.x + shape.width, shape.y + shape.height)
    case "line":
      return inside(shape.x1, shape.y1) && inside(shape.x2, shape.y2)
    case "text":
      return inside(shape.x, shape.y)
  }
}
