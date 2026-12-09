import type { LintRule } from "./lint-rule.ts"

// `void p.then(f)` は p が reject すると受け手がおらず unhandledRejection になる。
// 型情報を使う no-floating-promises は `void` の付いた形を見逃すので、構文木で見る。
export const floatingThen = {
  meta: {
    type: "problem",
    messages: {
      floatingThen:
        "`void <式>.then(<引数1つ>)` を書かない。reject の手は2つ目の引数に渡すか、async の関数で try に入れる",
    },
    schema: [],
  },
  create(context) {
    return {
      UnaryExpression(node) {
        const call = node.argument
        if (
          node.operator === "void" &&
          call.type === "CallExpression" &&
          call.callee.type === "MemberExpression" &&
          call.callee.property.type === "Identifier" &&
          call.callee.property.name === "then" &&
          call.arguments.length === 1
        ) {
          context.report({ node, messageId: "floatingThen" })
        }
      },
    }
  },
} satisfies LintRule
