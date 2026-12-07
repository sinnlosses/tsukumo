import { readFileSync } from "node:fs"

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
import { readMarkedRows } from "../../../scripts/document/figure-decision-table.ts"
import { REPOSITORY_ROOT } from "../../../scripts/shared/repository-root.ts"

const SERVER_FEATURE = readFileSync(
  `${REPOSITORY_ROOT}/docs/architecture/server-feature.md`,
  "utf8",
)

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

describe("server-feature.md の機能どうしのエッジの表", () => {
  test("登録簿から書き直した行と同じ（pnpm run format で直す）", () => {
    const table = readFeatureEdgeTable()

    expect(readMarkedRows(SERVER_FEATURE, table)).toEqual(table.rows)
  })

  test("手で1セル直した表は、登録簿の行と食い違う", () => {
    const table = readFeatureEdgeTable()
    const edited = SERVER_FEATURE.replace("| `view-server`", "| `view-servers`")

    expect(edited).not.toBe(SERVER_FEATURE)
    expect(readMarkedRows(edited, table)).not.toEqual(table.rows)
  })
})
