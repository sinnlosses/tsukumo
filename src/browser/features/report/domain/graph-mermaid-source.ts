// `graph` の塊を mermaid の flowchart のソースと凡例の項目にする。配色（群の地・色の目印・戻り道）の規則もここが持つ。

import {
  readGraphSource,
  type GraphChange,
  type GraphNodeShape,
  type GraphSourceGroup,
  type GraphTone,
} from "../../../../shared/report/graph-source.ts"
import type { ReportGraph } from "../../../../shared/report/report-block-diagram.ts"

/**
 * 書き手の名前はエッジを結ぶためだけに使い、ソースの ID は `n0`, `n1` … を振る（`end` などの予約語を避ける）。
 * ラベルはノードもエッジも必ず引用符で包む（`@`・`(`・`|` などを構文と読ませない）。
 * 読めない行は飛ばす。欠けた行の数は `GraphBrokenLineNote` が図の下に出す。
 */
export function graphSource(block: ReportGraph): string {
  const { nodes, edges, groups } = readGraphSource(block.source)
  const nodeLine = (index: number, indent: string): string => {
    const node = nodes[index]
    if (node === undefined) {
      return ""
    }
    const label = node.note === "" ? textLabel(node.name) : noteLabel(node.name, node.note)
    const id = mermaidId(index)
    switch (node.shape) {
      case "box":
        return `${indent}${id}[${label}]`
      case "round":
        return `${indent}${id}([${label}])`
      case "decision":
        return `${indent}${id}{${label}}`
    }
  }
  const grouped = new Set(groups.flatMap((group) => group.nodes))
  const nested = new Set(groups.flatMap((group) => group.inner))
  const groupLines = (index: number, indent: string): readonly string[] => {
    const group = groups[index]
    if (group === undefined) {
      return []
    }
    return [
      `${indent}subgraph g${String(index)}[${textLabel(group.name)}]`,
      ...group.inner.flatMap((at) => groupLines(at, `${indent}  `)),
      ...group.nodes.map((at) => nodeLine(at, `${indent}  `)),
      `${indent}end`,
    ]
  }
  const nodeLines = [
    ...nodes.flatMap((_, index) => (grouped.has(index) ? [] : [nodeLine(index, "  ")])),
    ...groups.flatMap((_, index) => (nested.has(index) ? [] : groupLines(index, "  "))),
  ]
  const groundOf = groupGrounds(groups)
  const groupStyleLines = groups.map(
    (group, index) =>
      `  style g${String(index)} ${group.tone === "none" ? graphGroundStyle(groundOf[index] ?? 1) : graphToneGroupStyle(group.tone)}`,
  )
  const edgeLines = edges.map((edge) => {
    const arrow = edge.label === "" ? "-->" : `-->|${textLabel(edge.label)}|`
    return `  ${mermaidId(edge.from)} ${arrow} ${mermaidId(edge.to)}`
  })
  const changes = new Set([...nodes, ...edges].map(({ change }) => change))
  const classDefLines = [
    ...GRAPH_CHANGES.filter(({ change }) => changes.has(change)).map(
      ({ change, color, dashed }) => `  classDef ${change} ${graphStroke(color, dashed, 3)}`,
    ),
    ...GRAPH_TONES.filter(({ tone }) =>
      nodes.some((node) => node.change === "unchanged" && node.tone === tone),
    ).map(
      ({ tone, color, fill }) =>
        `  classDef tone-${tone} fill:var(${fill}),${graphStroke(color, false, 1.5)}`,
    ),
  ]
  const classLines = nodes.flatMap((node, index) => {
    if (node.change !== "unchanged") {
      return [`  class ${mermaidId(index)} ${node.change}`]
    }
    return node.tone === "none" ? [] : [`  class ${mermaidId(index)} tone-${node.tone}`]
  })
  const linkStyleLines = edges.flatMap((edge, index) => {
    const style = GRAPH_CHANGES.find(({ change }) => change === edge.change)
    const color =
      style?.color ??
      (edge.returns ? GRAPH_RETURN_COLOR : undefined) ??
      GRAPH_TONES.find(({ tone }) => tone === edge.tone)?.color
    const dash = graphDashOf(edge)
    const properties = [
      ...(color === undefined
        ? []
        : [`stroke:var(${color})`, `stroke-width:${style === undefined ? "1.25" : "2"}px`]),
      ...(dash === undefined ? [] : [`stroke-dasharray:${dash}`]),
    ]
    return properties.length === 0 ? [] : [`  linkStyle ${String(index)} ${properties.join(",")}`]
  })
  return [
    `flowchart ${block.direction}`,
    ...nodeLines,
    ...edgeLines,
    ...groupStyleLines,
    ...classDefLines,
    ...classLines,
    ...linkStyleLines,
  ].join("\n")
}

/** 印の色はテーマのトークンで書き、`var(--…)` のまま渡す（hex への解決は `MermaidBlock`）。 */
const GRAPH_CHANGES = [
  { change: "added", color: "--state-ok", label: "足した", dashed: false },
  { change: "removed", color: "--state-ng", label: "消した", dashed: true },
  { change: "changed", color: "--state-warn", label: "変えた", dashed: false },
] as const satisfies readonly {
  readonly change: GraphChange
  readonly color: string
  readonly label: string
  readonly dashed: boolean
}[]

const GRAPH_RETURN_COLOR = "--graph-return"

/** 線の破線の型。凡例の見本（report-notation-legend.css）も同じ型で描く。 */
const GRAPH_DASHES = {
  removed: "10 5",
  returns: "10 4 2 4",
  dotted: "2 4",
} as const satisfies Record<string, string>

/** 色の目印の無い群に順に当てる地の色の数（`--graph-ground-1` 〜）。 */
const GRAPH_GROUND_COUNT = 3

/** 色の目印 → 系列色のトークン（`svg` の `tone` と同じ）と、ノードの地のトークン。 */
const GRAPH_TONES = [
  { tone: "a", color: "--chart-series-1", fill: "--graph-tone-fill-a" },
  { tone: "b", color: "--chart-series-2", fill: "--graph-tone-fill-b" },
  { tone: "c", color: "--chart-series-3", fill: "--graph-tone-fill-c" },
  { tone: "d", color: "--chart-series-4", fill: "--graph-tone-fill-d" },
  { tone: "e", color: "--chart-series-5", fill: "--graph-tone-fill-e" },
] as const satisfies readonly {
  readonly tone: GraphTone
  readonly color: string
  readonly fill: string
}[]

const GRAPH_SHAPES = [
  { shape: "round", label: "入口・出口" },
  { shape: "box", label: "処理" },
  { shape: "decision", label: "分岐" },
] as const satisfies readonly { readonly shape: GraphNodeShape; readonly label: string }[]

/** 凡例の1項目。`tone` の `label` は書き手の字（行内の記法を含みうる）。 */
type GraphLegendItem =
  | { readonly kind: "shape"; readonly shape: GraphNodeShape; readonly label: string }
  | {
      readonly kind: "change"
      readonly change: Exclude<GraphChange, "unchanged">
      readonly label: string
    }
  | { readonly kind: "return"; readonly label: string }
  | {
      readonly kind: "tone"
      readonly tone: ReportGraph["legend"][number]["tone"]
      readonly label: string
    }

/** `withShapes` が偽なら形の見本を出さない（形を描き分けないカードの連鎖の凡例）。 */
export function graphLegendItemsOf(
  block: ReportGraph,
  withShapes = true,
): readonly GraphLegendItem[] {
  const { nodes, edges } = readGraphSource(block.source)
  const shapes = GRAPH_SHAPES.filter(({ shape }) => nodes.some((node) => node.shape === shape))
  const shapeItems = !withShapes || shapes.length < 2 ? [] : shapes
  const changes = new Set([...nodes, ...edges].map(({ change }) => change))
  const changeItems = GRAPH_CHANGES.filter(({ change }) => changes.has(change))
  return [
    ...shapeItems.map(({ shape, label }): GraphLegendItem => ({ kind: "shape", shape, label })),
    ...changeItems.map(({ change, label }): GraphLegendItem => ({ kind: "change", change, label })),
    ...(edges.some((edge) => edge.returns)
      ? [{ kind: "return", label: "戻り道" } satisfies GraphLegendItem]
      : []),
    ...block.legend.map(({ tone, label }): GraphLegendItem => ({ kind: "tone", tone, label })),
  ]
}

/** 線の破線の型（`stroke-dasharray`）。重なるときは消した、戻り道、点線の順に先が効く。実線は `undefined`。 */
export function graphDashOf({
  change,
  returns,
  dashed,
}: {
  readonly change: GraphChange
  readonly returns: boolean
  readonly dashed: boolean
}): string | undefined {
  if (change === "removed") {
    return GRAPH_DASHES.removed
  }
  if (returns) {
    return GRAPH_DASHES.returns
  }
  return dashed ? GRAPH_DASHES.dotted : undefined
}

/** 群ごとの地の色の番号（1〜）。色の目印のある群は数えず 0。 */
export function groupGrounds(groups: readonly GraphSourceGroup[]): readonly number[] {
  let next = 0
  return groups.map((group) => {
    if (group.tone !== "none") {
      return 0
    }
    next += 1
    return ((next - 1) % GRAPH_GROUND_COUNT) + 1
  })
}

function graphGroundStyle(ground: number): string {
  return `fill:var(--graph-ground-${String(ground)}),stroke:var(--rule-quiet),stroke-width:1px`
}

function graphToneGroupStyle(tone: GraphTone): string {
  const color = GRAPH_TONES.find((entry) => entry.tone === tone)?.color ?? "--rule-quiet"
  return `fill:var(--surface),stroke:var(${color}),stroke-width:1px`
}

function mermaidId(index: number): string {
  return `n${String(index)}`
}

/** 書き手の字だけのラベル。mermaid はラベルを HTML として読むので、`<` `>` `&` は実体にする。 */
function textLabel(text: string): string {
  return quotedHtml(escapedForLabel(text))
}

/** 名前の下に小さい字で説明を置くノードのラベル。HTML の要素を組むのはここだけ。 */
function noteLabel(name: string, note: string): string {
  const lines = note.split("\n").map(escapedForLabel).join("<br/>")
  return quotedHtml(`${escapedForLabel(name)}<br/><sub>${lines}</sub>`)
}

function escapedForLabel(value: string): string {
  return value.replaceAll("&", "#amp;").replaceAll("<", "#lt;").replaceAll(">", "#gt;")
}

function quotedHtml(html: string): string {
  return `"${html.replaceAll('"', "#quot;").replaceAll("`", "#96;")}"`
}

function graphStroke(color: string, dashed: boolean, width: number): string {
  const dash = dashed ? ",stroke-dasharray:5 4" : ""
  return `stroke:var(${color}),stroke-width:${String(width)}px${dash}`
}
