import { describe, expect, test } from "vitest"

import { readMarkedRows } from "../../../scripts/document/marked-table.ts"
import {
  PLAIN_WORD_TABLE_END,
  PLAIN_WORD_TABLE_START,
  plainWordRows,
  rewritePlainWordTable,
} from "../../../scripts/document/plain-word-table.ts"
import { PLAIN_WORDS, VOCABULARY_READER } from "../../../src/server/report/core/rules/plain-word.ts"

describe("rewritePlainWordTable", () => {
  test("印に挟まれた範囲を、読み手の想定と語から組んだ表に書き直す", () => {
    const text = `前\n${PLAIN_WORD_TABLE_START}\n古い\n${PLAIN_WORD_TABLE_END}\n後\n`
    const rewritten = rewritePlainWordTable(text, PLAIN_WORDS)

    expect(
      readMarkedRows(rewritten, { start: PLAIN_WORD_TABLE_START, end: PLAIN_WORD_TABLE_END }),
    ).toEqual(plainWordRows(PLAIN_WORDS))
    expect(rewritten).toContain(VOCABULARY_READER)
    expect(rewritten).not.toContain("古い")
  })

  test("印が無い文書は変えない", () => {
    expect(rewritePlainWordTable("本文\n", PLAIN_WORDS)).toBe("本文\n")
  })
})
