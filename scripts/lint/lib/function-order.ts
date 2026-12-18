import { dropWhile } from "remeda"

import type { LintNode, LintRule, LintSourceCode, LintStatement } from "./lint-rule.ts"

type TopLevelFunction = {
  readonly declaration: LintNode
  readonly statement: LintStatement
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
    fixable: "code",
  },
  create(context) {
    const { sourceCode } = context
    return {
      Program(node) {
        const fromFirstInternal = dropWhile(topLevelFunctions(node.body), (fn) => fn.exported)
        const firstInternal = fromFirstInternal[0]
        for (const { declaration, exported, statement } of fromFirstInternal) {
          if (!exported) {
            continue
          }
          const moved = movableRange(sourceCode, node.body, declaration, statement)
          const target =
            firstInternal === undefined
              ? undefined
              : leadingStart(sourceCode, firstInternal.statement)
          context.report({
            node: declaration,
            messageId: "functionOrder",
            fix:
              moved === undefined || target === undefined
                ? undefined
                : (fixer) => [
                    fixer.removeRange(moved),
                    fixer.insertTextBeforeRange(
                      [target, target],
                      `${sourceCode.text.slice(...moved)}\n`,
                    ),
                  ],
          })
        }
      },
    }
  },
} satisfies LintRule

/**
 * 直す対象は `export` 付きの `function` 宣言だけ。
 * オーバーロード・コメントの対が切れる形・文が1つの宣言でない形は動かさない。
 */
function movableRange(
  sourceCode: LintSourceCode,
  body: readonly LintStatement[],
  declaration: LintNode,
  statement: LintStatement,
): [number, number] | undefined {
  if (
    declaration.type !== "FunctionDeclaration" ||
    declaration.id === null ||
    (statement.type !== "ExportNamedDeclaration" && statement.type !== "ExportDefaultDeclaration")
  ) {
    return undefined
  }
  const name = declaration.id.name
  const hasOverload = body.some((other) => {
    const inner = "declaration" in other ? other.declaration : other
    return inner?.type === "TSDeclareFunction" && inner.id?.name === name
  })
  const start = leadingStart(sourceCode, statement)
  if (hasOverload || start === undefined) {
    return undefined
  }
  const end =
    sourceCode.text[statement.range[1]] === "\n" ? statement.range[1] + 1 : statement.range[1]
  return [start, end]
}

/** 文の直前の、行頭から始まるコメントを含めた開始位置。ディレクティブのコメントがあれば `undefined`。 */
function leadingStart(sourceCode: LintSourceCode, statement: LintStatement): number | undefined {
  const comments = sourceCode.getCommentsBefore(statement).filter((comment) => {
    const lineStart = sourceCode.text.lastIndexOf("\n", comment.start - 1) + 1
    return sourceCode.text.slice(lineStart, comment.start).trim() === ""
  })
  if (comments.some((comment) => /(?:oxlint|eslint)-(?:disable|enable)/u.test(comment.value))) {
    return undefined
  }
  return comments[0]?.start ?? statement.range[0]
}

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
      statement,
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
