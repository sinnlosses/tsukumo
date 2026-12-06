import { readFileSync } from "node:fs"

import { entries } from "remeda"
import { describe, expect, test } from "vitest"

import {
  PLAIN_WORD_TABLE_END,
  PLAIN_WORD_TABLE_PATHS,
  PLAIN_WORD_TABLE_START,
  plainWordRows,
  readPlainWordRows,
  rewritePlainWordTable,
} from "../../../scripts/document/plain-word-table.ts"
import { REPOSITORY_ROOT } from "../../../scripts/shared/repository-root.ts"
import { PLAIN_WORDS, VOCABULARY_READER } from "../../../src/server/report/core/rules/plain-word.ts"

describe("rewritePlainWordTable", () => {
  test("印に挟まれた範囲を、読み手の想定と語から組んだ表に書き直す", () => {
    const text = `前\n${PLAIN_WORD_TABLE_START}\n古い\n${PLAIN_WORD_TABLE_END}\n後\n`
    const rewritten = rewritePlainWordTable(text, PLAIN_WORDS)

    expect(readPlainWordRows(rewritten)).toEqual(plainWordRows(PLAIN_WORDS))
    expect(rewritten).toContain(VOCABULARY_READER)
    expect(rewritten).not.toContain("古い")
  })

  test("印が無い文書は変えない", () => {
    expect(rewritePlainWordTable("本文\n", PLAIN_WORDS)).toBe("本文\n")
  })
})

describe("用語集の表", () => {
  test.each(entries(PLAIN_WORD_TABLE_PATHS))(
    "段階 %s の表に、PLAIN_WORDS から書き直した行と読み手の想定が書かれている（pnpm run format で直す）",
    (stage, path) => {
      const text = readFileSync(`${REPOSITORY_ROOT}/${path}`, "utf8")

      expect(readPlainWordRows(text)).toEqual(
        plainWordRows(PLAIN_WORDS.filter((word) => word.stage === stage)),
      )
      expect(text).toContain(VOCABULARY_READER)
    },
  )
})
