import { describe, expect, test } from "vitest"

import {
  FIGURE_DECISION_TABLES,
  rewriteFigureDecisionTables,
} from "../../../scripts/document/figure-decision-table.ts"
import { readMarkedRows } from "../../../scripts/document/marked-table.ts"

describe("rewriteFigureDecisionTables", () => {
  test("印に挟まれた範囲を、それぞれの表に書き直す", () => {
    const text = FIGURE_DECISION_TABLES.map(
      (table) => `前\n${table.start}\n古い\n${table.end}\n後\n`,
    ).join("")
    const rewritten = rewriteFigureDecisionTables(text)

    for (const table of FIGURE_DECISION_TABLES) {
      expect(readMarkedRows(rewritten, table)).toEqual(table.rows)
    }
  })

  test("印が無い文書は変えない", () => {
    expect(rewriteFigureDecisionTables("本文\n")).toBe("本文\n")
  })
})
