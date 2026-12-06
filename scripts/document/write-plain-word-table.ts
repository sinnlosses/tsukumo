// 用語集の語彙表を、`PLAIN_WORDS` から段階ごとに書き直す（`pnpm run format` が打つ）。

import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { entries } from "remeda"

import { PLAIN_WORDS } from "../../src/server/report/core/rules/plain-word.ts"
import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import { PLAIN_WORD_TABLE_PATHS, rewritePlainWordTable } from "./plain-word-table.ts"

for (const [stage, path] of entries(PLAIN_WORD_TABLE_PATHS)) {
  const fullPath = join(REPOSITORY_ROOT, path)
  const text = readFileSync(fullPath, "utf8")
  const rewritten = rewritePlainWordTable(
    text,
    PLAIN_WORDS.filter((word) => word.stage === stage),
  )
  if (rewritten !== text) {
    writeFileSync(fullPath, rewritten)
  }
}
