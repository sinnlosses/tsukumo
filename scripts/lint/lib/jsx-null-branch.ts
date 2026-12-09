import type { LintExpression, LintRule } from "./lint-rule.ts"

export const jsxNullBranch = {
  meta: {
    type: "problem",
    messages: {
      jsxNullBranch:
        "JSX の子に片方の枝が null か undefined の三項を書かない。`{条件 && <部品 />}` で書く",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXExpressionContainer(node) {
        if (
          (node.parent.type !== "JSXElement" && node.parent.type !== "JSXFragment") ||
          node.expression.type === "JSXEmptyExpression"
        ) {
          return
        }
        for (const conditional of nullBranchConditionals(node.expression)) {
          context.report({ node: conditional, messageId: "jsxNullBranch" })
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
