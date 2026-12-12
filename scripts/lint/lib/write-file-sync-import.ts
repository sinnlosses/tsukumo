import type { LintRule } from "./lint-rule.ts"

const FS_MODULES = new Set(["node:fs", "fs"]) satisfies ReadonlySet<string>

export const writeFileSyncImport = {
  meta: {
    type: "problem",
    messages: {
      writeFileSyncImport:
        "writeFileSync を取り込まない。テキストは writeFileAtomic で書く。置き換えでは足りない書き方だけ、その import の行に理由つきの disable を付ける",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (!FS_MODULES.has(node.source.value)) {
          return
        }
        for (const specifier of node.specifiers) {
          if (
            specifier.type !== "ImportSpecifier" ||
            (specifier.imported.type === "Identifier" &&
              specifier.imported.name === "writeFileSync")
          ) {
            context.report({ node: specifier, messageId: "writeFileSyncImport" })
          }
        }
      },
    }
  },
} satisfies LintRule
