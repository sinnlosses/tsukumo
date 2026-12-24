// `components/ui/` の外にある素の `<button>`（名前が `button` の JSX の開きタグ）を構文木で数える。

import { descendants, objectField, parseProgram, stringField } from "../dev/lib/ast-node.ts"
import type { SourceTable } from "./source-table.ts"

const BROWSER_PREFIX = "browser/"
const UI_DIRECTORY = "browser/components/ui/"

export function rawButtonTotal(table: SourceTable): number {
  return Object.entries(table)
    .filter(
      ([relPath]) =>
        relPath.startsWith(BROWSER_PREFIX) &&
        relPath.endsWith(".tsx") &&
        !relPath.startsWith(UI_DIRECTORY),
    )
    .reduce((sum, [relPath, source]) => sum + rawButtonCount(relPath, source), 0)
}

/** 開きタグ（自己終了タグを含む）の数。コメントと文字列の中は構文木に現れないので数えない。読めないソースは 0。 */
function rawButtonCount(fromPath: string, source: string): number {
  const program = parseProgram(fromPath, source)
  if (program === undefined) {
    return 0
  }
  return descendants(program).filter(
    (node) =>
      stringField(node, "type") === "JSXOpeningElement" &&
      stringField(objectField(node, "name"), "type") === "JSXIdentifier" &&
      stringField(objectField(node, "name"), "name") === "button",
  ).length
}
