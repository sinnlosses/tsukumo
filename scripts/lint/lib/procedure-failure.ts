import type { LintRule } from "./lint-rule.ts"

// 手続きは port が畳んだ値の `kind` だけを見る。失敗を畳んで足跡を残すのは、port を呼ぶ最も外側（`src/wiring/` の `foldPortFailure`）の1か所。
export const procedureFailure = {
  meta: {
    type: "problem",
    messages: {
      procedureFailure:
        "手続きに `.catch(` も `try` も書かない。失敗は port の側（`src/wiring/` の `foldPortFailure`）で畳んで足跡を残し、手続きは `kind` の分岐だけにする",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        if (
          node.callee.type === "MemberExpression" &&
          node.callee.property.type === "Identifier" &&
          node.callee.property.name === "catch"
        ) {
          context.report({ node: node.callee.property, messageId: "procedureFailure" })
        }
      },
      TryStatement(node) {
        context.report({ node, messageId: "procedureFailure" })
      },
    }
  },
} satisfies LintRule
