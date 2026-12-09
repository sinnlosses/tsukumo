import { isHookName } from "./hook-name.ts"
import type { LintRule } from "./lint-rule.ts"

export const presenterHookCall = {
  meta: {
    type: "problem",
    messages: {
      presenterHookCall:
        "presenter はフックを呼ばない。state と副作用は container（presentational- の付かない側）に置く",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee.type === "Identifier" && isHookName(node.callee.name)) {
          context.report({ node, messageId: "presenterHookCall" })
        }
      },
    }
  },
} satisfies LintRule
