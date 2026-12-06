// 表示のオーナーの外の分野にある文書を読み、表示の値の記述を文書ごとに数える、という概念1つを持つ。

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { countDisplayValues } from "../display-value.ts"
import { listSourcePaths } from "./source-file-list.ts"

const COUNTED_FIELDS = ["docs/architecture/display", "docs/glossary", "docs/requirements"] as const

const DECLARED_PROPERTY = /--[a-z][a-z0-9-]*(?=\s*:)/g

/** `root` 以下の対象の文書から、値の記述が1件以上ある文書のパスと件数の対応を返す。 */
export function collectDisplayValueCounts(root: string): Record<string, number> {
  const paths = listSourcePaths(root)
  const declaredProperties = readDeclaredProperties(root, paths.filter(isDeclaringSource))
  return Object.fromEntries(
    paths.filter(isCountedDocument).flatMap((path) => {
      const count = countDisplayValues(readFileSync(join(root, path), "utf8"), declaredProperties)
      return count > 0 ? [[path, count] as const] : []
    }),
  )
}

function isCountedDocument(path: string): boolean {
  return COUNTED_FIELDS.some(
    (field) => path === `${field}.md` || (path.startsWith(`${field}/`) && path.endsWith(".md")),
  )
}

function isDeclaringSource(path: string): boolean {
  return path.startsWith("src/") && /\.(css|ts|tsx)$/.test(path)
}

function readDeclaredProperties(root: string, paths: readonly string[]): Set<string> {
  return new Set(
    paths.flatMap((path) => readFileSync(join(root, path), "utf8").match(DECLARED_PROPERTY) ?? []),
  )
}
