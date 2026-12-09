import { dropWhile } from "remeda"

import type { LintNode, LintRule, LintStatement } from "./lint-rule.ts"

type TopLevelFunction = {
  readonly declaration: LintNode
  readonly name: string
  readonly exported: boolean
}

export const functionOrder = {
  meta: {
    type: "problem",
    messages: {
      functionOrder:
        "export する関数は export しない関数より前に置く（docs/coding-standards/typescript-writing.md「関数の並び順」）",
    },
    schema: [],
  },
  create(context) {
    return {
      Program(node) {
        const fromFirstInternal = dropWhile(topLevelFunctions(node.body), (fn) => fn.exported)
        for (const { declaration, exported } of fromFirstInternal) {
          if (exported) {
            context.report({ node: declaration, messageId: "functionOrder" })
          }
        }
      },
    }
  },
} satisfies LintRule

function topLevelFunctions(body: readonly LintStatement[]): ReadonlyArray<TopLevelFunction> {
  const listed = new Set(body.flatMap(listedNames))
  return body.flatMap((statement) => {
    const exported =
      statement.type === "ExportNamedDeclaration" || statement.type === "ExportDefaultDeclaration"
    const declaration = exported ? statement.declaration : statement
    if (declaration === null) {
      return []
    }
    return functionsIn(declaration).map((fn) => ({
      ...fn,
      exported: exported || listed.has(fn.name),
    }))
  })
}

function functionsIn(
  node: LintNode,
): ReadonlyArray<Pick<TopLevelFunction, "declaration" | "name">> {
  if (node.type === "FunctionDeclaration") {
    return [{ declaration: node, name: node.id?.name ?? "default" }]
  }
  if (node.type !== "VariableDeclaration" || node.kind !== "const") {
    return []
  }
  return node.declarations.flatMap((declarator) => {
    const { id, init } = declarator
    return id.type === "Identifier" &&
      (init?.type === "FunctionExpression" || init?.type === "ArrowFunctionExpression")
      ? [{ declaration: declarator, name: id.name }]
      : []
  })
}

function listedNames(statement: LintStatement): readonly string[] {
  if (statement.type !== "ExportNamedDeclaration" || statement.source !== null) {
    return []
  }
  return statement.specifiers.map(({ local }) =>
    local.type === "Identifier" ? local.name : local.value,
  )
}
