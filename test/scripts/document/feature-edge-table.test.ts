import { describe, expect, test } from "vitest"

import {
  buildFeatureEdgeGraph,
  FEATURE_GRAPH_END,
  FEATURE_GRAPH_START,
  rewriteFeatureEdgeGraph,
  buildFeatureEdgeTable,
  readFeatureEdgeTable,
  rewriteFeatureEdgeTable,
} from "../../../scripts/document/feature-edge-table.ts"
import { readMarkedRows } from "../../../scripts/document/marked-table.ts"

describe("buildFeatureEdgeTable", () => {
  const imports = { a: ["b", "c"], b: [], c: ["b"], d: [] }

  test("機能と許す先が、行に全部残る", () => {
    const text = buildFeatureEdgeTable(imports)
      .rows.map((cells) => cells.join(" "))
      .join("\n")

    for (const name of ["a", "b", "c", "d"]) {
      expect(text).toContain(`\`${name}\``)
    }
    expect(buildFeatureEdgeTable(imports).rows).toEqual([
      ["`a`", "`b` `c`"],
      ["`c`", "`b`"],
      ["そのほか", "—（葉。`b` `d`）"],
    ])
  })

  test("許す先を1つ落とした入力は、出力から欠ける", () => {
    const dropped = buildFeatureEdgeTable({ ...imports, a: ["b"] })

    expect(dropped.rows).not.toEqual(buildFeatureEdgeTable(imports).rows)
  })
})

describe("buildFeatureEdgeGraph", () => {
  const imports = { "a-x": ["b", "c"], b: [], c: ["b"], d: [] }

  test("機能を箱、許可を矢印にし、末端は囲みにまとめる", () => {
    expect(buildFeatureEdgeGraph(imports)).toBe(
      [
        "flowchart LR",
        '  a_x["a-x"]',
        '  c["c"]',
        '  subgraph leaves["末端（import しない機能）"]',
        '    b["b"]',
        '    d["d"]',
        "  end",
        "  a_x --> b",
        "  a_x --> c",
        "  c --> b",
      ].join("\n"),
    )
  })

  test("印に挟まれた範囲だけをコードブロックに書き直し、印が無ければ変えない", () => {
    const text = `前\n${FEATURE_GRAPH_START}\n古い\n${FEATURE_GRAPH_END}\n後\n`

    expect(rewriteFeatureEdgeGraph(text, "G")).toBe(
      `前\n${FEATURE_GRAPH_START}\n\n\`\`\`mermaid\nG\n\`\`\`\n\n${FEATURE_GRAPH_END}\n後\n`,
    )
    expect(rewriteFeatureEdgeGraph("本文\n", "G")).toBe("本文\n")
  })
})

describe("rewriteFeatureEdgeTable", () => {
  test("印に挟まれた範囲を表に書き直し、印が無い文書は変えない", () => {
    const table = readFeatureEdgeTable()
    const rewritten = rewriteFeatureEdgeTable(`前\n${table.start}\n古い\n${table.end}\n後\n`)

    expect(readMarkedRows(rewritten, table)).toEqual(table.rows)
    expect(rewriteFeatureEdgeTable("本文\n")).toBe("本文\n")
  })
})
