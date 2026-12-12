// `src/` 配下のソースファイルの再帰走査。

import { readdirSync, statSync } from "node:fs"

import { REPOSITORY_ROOT } from "./repository-root.ts"

const SRC_ROOT = `${REPOSITORY_ROOT}/src`

// 並んで走る e2e が書いて消す生成物と、`astryx theme build` の組み立て物。
// e2e の生成物は走査で拾うと stat の前にファイルが消えて落ちる。組み立て物は `--check` が見張る。
const GENERATED_DIRECTORIES = [
  `${REPOSITORY_ROOT}/test/e2e/output`,
  `${SRC_ROOT}/browser/components/ui/theme-root/built`,
]

// `sourceTable` に入れる拡張子。これに収まる拡張子での `src/` の列挙だけが表から引ける。
export const TABLE_EXTENSIONS = [".ts", ".tsx", ".css"] as const

export function walkSourceFiles(
  root: string,
  dir: string,
  extensions: readonly string[],
): readonly string[] {
  return readdirSync(dir).flatMap((name) => {
    const fullPath = `${dir}/${name}`
    if (GENERATED_DIRECTORIES.includes(fullPath)) {
      return []
    }
    const stat = statSync(fullPath, { throwIfNoEntry: false })
    if (stat === undefined) {
      return []
    }
    if (stat.isDirectory()) {
      return walkSourceFiles(root, fullPath, extensions)
    }
    return extensions.some((extension) => name.endsWith(extension))
      ? [fullPath.slice(root.length + 1)]
      : []
  })
}
