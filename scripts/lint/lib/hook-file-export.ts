import { isHookName } from "./hook-name.ts"
import type { LintRule, LintStatement } from "./lint-rule.ts"

export const hookFileExport = {
  meta: {
    type: "problem",
    messages: {
      hookFileExport: "hooks/ のファイルはフック（use で始まる名前）を1つ以上公開する",
    },
    schema: [],
  },
  create(context) {
    return {
      Program(node) {
        if (!node.body.flatMap((statement) => exportedNames(statement)).some(isHookName)) {
          context.report({ node, messageId: "hookFileExport" })
        }
      },
    }
  },
} satisfies LintRule

type ExportNamedDeclaration = Extract<LintStatement, { type: "ExportNamedDeclaration" }>

function exportedNames(statement: LintStatement): readonly string[] {
  if (statement.type !== "ExportNamedDeclaration") {
    return []
  }
  return [
    ...declaredNames(statement.declaration),
    ...statement.specifiers.map(({ exported }) =>
      exported.type === "Identifier" ? exported.name : exported.value,
    ),
  ]
}

function declaredNames(declaration: ExportNamedDeclaration["declaration"]): readonly string[] {
  if (declaration === null) {
    return []
  }
  if (declaration.type === "VariableDeclaration") {
    return declaration.declarations.flatMap(({ id }) => (id.type === "Identifier" ? [id.name] : []))
  }
  return declaration.id?.type === "Identifier" ? [declaration.id.name] : []
}
