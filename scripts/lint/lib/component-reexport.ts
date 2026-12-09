import { posix } from "node:path"

import type { LintRule } from "./lint-rule.ts"
import { PAGE_CONCEPT_DIRECTORIES } from "./page-concept-directory.ts"

export const componentReexport = {
  meta: {
    type: "problem",
    messages: {
      componentReexport:
        "部品の <部品>.tsx は、自分の components/ と概念のディレクトリの中を export … from で再エクスポートしない",
    },
    schema: [],
  },
  create(context) {
    if (!isComponentEntry(context.filename)) {
      return {}
    }
    const componentDirectory = posix.dirname(context.filename)
    return {
      ExportNamedDeclaration(node) {
        if (node.source !== null && isOwnedPath(componentDirectory, node.source.value)) {
          context.report({ node, messageId: "componentReexport" })
        }
      },
      ExportAllDeclaration(node) {
        if (isOwnedPath(componentDirectory, node.source.value)) {
          context.report({ node, messageId: "componentReexport" })
        }
      },
    }
  },
} satisfies LintRule

// 画面の下に限るのは .oxlintrc.json の files が持つ。
function isComponentEntry(filename: string): boolean {
  const stem = posix.basename(filename, ".tsx")
  const [grandparent, parent] = posix.dirname(filename).split("/").slice(-2)
  return grandparent === "components" && parent === stem && stem !== "hooks"
}

function isOwnedPath(componentDirectory: string, specifier: string): boolean {
  if (!specifier.startsWith(".")) {
    return false
  }
  const [head, ...rest] = posix
    .relative(componentDirectory, posix.join(componentDirectory, specifier))
    .split("/")
  return (
    head !== undefined &&
    rest.length > 0 &&
    (head === "components" || PAGE_CONCEPT_DIRECTORIES.has(head))
  )
}
