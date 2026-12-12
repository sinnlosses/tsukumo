import type { LintRule } from "./lint-rule.ts"

const CHILD_PROCESS_MODULES = new Set([
  "node:child_process",
  "child_process",
]) satisfies ReadonlySet<string>

export const childProcessWholesaleImport = {
  meta: {
    type: "problem",
    messages: {
      childProcessWholesaleImport:
        "node:child_process は名前つきで import する。名前空間・default で取り込むと、どの関数で起こすかを追えない",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (!CHILD_PROCESS_MODULES.has(node.source.value)) {
          return
        }
        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier") {
            context.report({ node: specifier, messageId: "childProcessWholesaleImport" })
          }
        }
      },
    }
  },
} satisfies LintRule
