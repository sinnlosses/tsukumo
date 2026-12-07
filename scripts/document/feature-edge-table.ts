// サーバの機能どうしのエッジの表と依存図を、`FEATURE_REGISTRY` の `serverFeatureImports` から組み立てる。
// 範囲は、開始と終了の印のコメントに挟まれた行。

import { FEATURE_REGISTRY } from "../shared/feature-registry.ts"
import { rewriteMarkedTable, type MarkedTable } from "./figure-decision-table.ts"

/** 機能ごとの、読んでよい機能（自分を除く）。キーの並びが表の行と図の箱の並びになる。 */
type FeatureImports = Readonly<Record<string, readonly string[]>>

const LEAF_ROW_NAME = "そのほか"

/** 機能ごとの読んでよい機能から、表（見出しと行）を組み立てる。 */
export function buildFeatureEdgeTable(imports: FeatureImports): MarkedTable {
  const { withEdges, leaves } = featureEdges(imports)
  return {
    start: "<!-- feature-edge-table:start -->",
    end: "<!-- feature-edge-table:end -->",
    columns: ["機能（import する側）", "読んでよい機能"],
    rows: [
      ...withEdges.map((edge) => [quoted([edge.feature]), quoted(edge.allowed)]),
      [LEAF_ROW_NAME, `—（葉。${quoted(leaves.map((edge) => edge.feature))}）`],
    ],
  }
}

export const FEATURE_GRAPH_START = "<!-- feature-edge-graph:start -->"
export const FEATURE_GRAPH_END = "<!-- feature-edge-graph:end -->"

/** 機能ごとの読んでよい機能から、Mermaid の `flowchart LR` の本文（コードブロックの中身）を組み立てる。 */
export function buildFeatureEdgeGraph(imports: FeatureImports): string {
  const { withEdges, leaves } = featureEdges(imports)
  return [
    "flowchart LR",
    ...withEdges.map((edge) => `  ${nodeId(edge.feature)}["${edge.feature}"]`),
    '  subgraph leaves["末端（import しない機能）"]',
    ...leaves.map((edge) => `    ${nodeId(edge.feature)}["${edge.feature}"]`),
    "  end",
    ...withEdges.flatMap((edge) =>
      edge.allowed.map((to) => `  ${nodeId(edge.feature)} --> ${nodeId(to)}`),
    ),
  ].join("\n")
}

/** 文書の印に挟まれた範囲を、機能の依存図のコードブロックに書き直す。印が無ければ変えない。 */
export function rewriteFeatureEdgeGraph(text: string, graph: string): string {
  const start = text.indexOf(FEATURE_GRAPH_START)
  const end = text.indexOf(FEATURE_GRAPH_END)
  if (start < 0 || end < start) {
    return text
  }
  return `${text.slice(0, start + FEATURE_GRAPH_START.length)}\n\n\`\`\`mermaid\n${graph}\n\`\`\`\n\n${text.slice(end)}`
}

/** 文書に置く依存図の本文。登録簿から読む。 */
export function readFeatureEdgeGraph(): string {
  return buildFeatureEdgeGraph(FEATURE_REGISTRY.serverFeatureImports)
}

/** 文書に置く表。登録簿から読む。 */
export function readFeatureEdgeTable(): MarkedTable {
  return buildFeatureEdgeTable(FEATURE_REGISTRY.serverFeatureImports)
}

/** 文書の印に挟まれた範囲を、機能どうしのエッジの表に書き直す。印が無ければ変えない。 */
export function rewriteFeatureEdgeTable(text: string): string {
  return rewriteMarkedTable(text, readFeatureEdgeTable())
}

type FeatureEdge = { readonly feature: string; readonly allowed: readonly string[] }

/** 機能を、辺を持つ機能と末端の機能に分ける。 */
function featureEdges(imports: FeatureImports): {
  readonly withEdges: readonly FeatureEdge[]
  readonly leaves: readonly FeatureEdge[]
} {
  const edges = Object.entries(imports).map(([feature, allowed]) => ({ feature, allowed }))
  return {
    withEdges: edges.filter((edge) => edge.allowed.length > 0),
    leaves: edges.filter((edge) => edge.allowed.length === 0),
  }
}

function nodeId(feature: string): string {
  return feature.replaceAll("-", "_")
}

function quoted(names: readonly string[]): string {
  return names.map((name) => `\`${name}\``).join(" ")
}
