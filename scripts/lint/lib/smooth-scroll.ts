import type { LintRule } from "./lint-rule.ts"

export const smoothScroll = {
  meta: {
    type: "problem",
    messages: {
      smoothScroll: '"smooth" を書かない。smoothScrollBehavior() を渡す',
    },
    schema: [],
  },
  create(context) {
    return {
      Literal(node) {
        if (node.value === "smooth") {
          context.report({ node, messageId: "smoothScroll" })
        }
      },
      TemplateLiteral(node) {
        if (node.expressions.length === 0 && node.quasis[0]?.value.cooked === "smooth") {
          context.report({ node, messageId: "smoothScroll" })
        }
      },
    }
  },
} satisfies LintRule
