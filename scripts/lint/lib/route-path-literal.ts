import type { LintRule } from "./lint-rule.ts"

const ROUTE_PATHS = new Set(["/ws", "/character/", "/vendor/"]) satisfies ReadonlySet<string>

export const routePathLiteral = {
  meta: {
    type: "problem",
    messages: {
      routePathLiteral: "経路名は `src/shared/` の定数を import で共有する",
    },
    schema: [],
  },
  create(context) {
    return {
      Literal(node) {
        if (typeof node.value === "string" && ROUTE_PATHS.has(node.value)) {
          context.report({ node, messageId: "routePathLiteral" })
        }
      },
      TemplateLiteral(node) {
        const cooked = node.quasis[0]?.value.cooked
        if (
          node.expressions.length === 0 &&
          cooked !== undefined &&
          cooked !== null &&
          ROUTE_PATHS.has(cooked)
        ) {
          context.report({ node, messageId: "routePathLiteral" })
        }
      },
    }
  },
} satisfies LintRule
