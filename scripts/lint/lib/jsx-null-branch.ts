import type { LintExpression, LintRule } from "./lint-rule.ts"

const COMPARISON_OPERATORS = new Set([
  "===",
  "!==",
  "==",
  "!=",
  "<",
  "<=",
  ">",
  ">=",
  "in",
  "instanceof",
])

export const jsxNullBranch = {
  meta: {
    type: "problem",
    messages: {
      jsxNullBranch:
        "JSX の子に片方の枝が null か undefined の三項を書かない。`{条件 && <部品 />}` で書く",
    },
    schema: [],
    fixable: "code",
  },
  create(context) {
    const { sourceCode } = context
    return {
      JSXExpressionContainer(node) {
        if (
          (node.parent.type !== "JSXElement" && node.parent.type !== "JSXFragment") ||
          node.expression.type === "JSXEmptyExpression"
        ) {
          return
        }
        for (const conditional of nullBranchConditionals(node.expression)) {
          const { test, consequent, alternate } = conditional
          const fixable =
            (consequent.type === "JSXElement" || consequent.type === "JSXFragment") &&
            isEmptyBranch(alternate) &&
            ((test.type === "BinaryExpression" && COMPARISON_OPERATORS.has(test.operator)) ||
              (test.type === "UnaryExpression" && test.operator === "!"))
          context.report({
            node: conditional,
            messageId: "jsxNullBranch",
            fix: fixable
              ? (fixer) =>
                  fixer.replaceText(
                    conditional,
                    `${sourceCode.getText(test)} && ${sourceCode.getText(consequent)}`,
                  )
              : undefined,
          })
        }
      },
    }
  },
} satisfies LintRule

type ConditionalExpression = Extract<LintExpression, { type: "ConditionalExpression" }>

// 中の JSX の要素には入らない。その子は別の JSXExpressionContainer として来る。
function nullBranchConditionals(expression: LintExpression): readonly ConditionalExpression[] {
  switch (expression.type) {
    case "ConditionalExpression":
      return [
        ...(isEmptyBranch(expression.consequent) || isEmptyBranch(expression.alternate)
          ? [expression]
          : []),
        ...nullBranchConditionals(expression.consequent),
        ...nullBranchConditionals(expression.alternate),
      ]
    case "LogicalExpression":
      return [
        ...nullBranchConditionals(expression.left),
        ...nullBranchConditionals(expression.right),
      ]
    default:
      return []
  }
}

function isEmptyBranch(expression: LintExpression): boolean {
  return (
    (expression.type === "Literal" && expression.raw === "null") ||
    (expression.type === "Identifier" && expression.name === "undefined")
  )
}
