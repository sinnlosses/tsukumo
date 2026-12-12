// `src/` からの相対パスから本文への表。

import { readFileSync } from "node:fs"

import { REPOSITORY_ROOT } from "./repository-root.ts"
import { TABLE_EXTENSIONS, walkSourceFiles } from "./source-walk.ts"

const SRC_ROOT = `${REPOSITORY_ROOT}/src`

/** `src/` からの相対パスから本文への表。globalSetup が実行ごとに1回読み、`inject("sourceTable")` で配る。 */
export type SourceTable = Readonly<Record<string, string>>

export function readSourceTable(): SourceTable {
  return Object.fromEntries(
    walkSourceFiles(SRC_ROOT, SRC_ROOT, TABLE_EXTENSIONS).map((relPath) => [
      relPath,
      readFileSync(`${SRC_ROOT}/${relPath}`, "utf8"),
    ]),
  )
}
