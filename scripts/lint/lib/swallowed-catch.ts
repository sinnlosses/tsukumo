import type { LintExpression, LintNode, LintRule } from "./lint-rule.ts"

// 「正当な握りつぶしか」は文の意味で決まるので、機械が見るのは形だけにする。
const FOOTPRINT_CALLEES = ["reportFailure", "report"]

type Range = { readonly start: number; readonly end: number }
type Target = { readonly node: LintNode; readonly report: Range; readonly body: Range }

export const swallowedCatch = {
  meta: {
    type: "problem",
    messages: {
      swallowedCatch:
        "足跡も `//` の理由も無い握りつぶしを書かない。足跡は `reportFailure` を呼び場所の名前を `SWALLOWED_FAILURE_PLACES` へ足す。足跡を持たない層は、なぜ無視してよいかを `//` の1行で catch の本文の先頭に書く",
    },
    schema: [],
  },
  create(context) {
    const { sourceCode } = context
    const footprintCalls: Range[] = []
    const targets: Target[] = []

    function hasReason(target: Target): boolean {
      const lineStart = sourceCode.text.lastIndexOf("\n", target.report.start - 1) + 1
      const previousLineStart = sourceCode.text.lastIndexOf("\n", Math.max(lineStart - 2, 0)) + 1
      return sourceCode
        .getAllComments()
        .some(
          (comment) =>
            comment.type === "Line" &&
            ((comment.start >= target.report.start && comment.end <= target.body.end) ||
              (comment.start >= previousLineStart &&
                comment.end <= lineStart &&
                sourceCode.text.slice(previousLineStart, comment.start).trim() === "")),
        )
    }

    return {
      CallExpression(node) {
        const { callee } = node
        const name =
          callee.type === "Identifier"
            ? callee.name
            : callee.type === "MemberExpression" && callee.property.type === "Identifier"
              ? callee.property.name
              : undefined
        if (name !== undefined && FOOTPRINT_CALLEES.includes(name)) {
          footprintCalls.push(node)
        }
        const handler = node.arguments[0]
        if (
          callee.type === "MemberExpression" &&
          name === "catch" &&
          node.arguments.length === 1 &&
          (handler?.type === "ArrowFunctionExpression" || handler?.type === "FunctionExpression") &&
          handler.params.length === 0 &&
          handler.body !== null &&
          (handler.body.type === "BlockStatement" || isAbsentValue(handler.body))
        ) {
          targets.push({ node: handler, report: handler, body: handler.body })
        }
      },
      CatchClause(node) {
        if (node.param === null) {
          targets.push({ node, report: node, body: node.body })
        }
      },
      "Program:exit"() {
        for (const target of targets) {
          const hasFootprint = footprintCalls.some(
            (call) => call.start >= target.body.start && call.end <= target.body.end,
          )
          if (!hasFootprint && !hasReason(target)) {
            context.report({ node: target.node, messageId: "swallowedCatch" })
          }
        }
      },
    }
  },
} satisfies LintRule

/** 失敗の代わりに「無い」を返すだけの式（`undefined`・`null`・`[]`）。名前の付いた値は含めない。 */
function isAbsentValue(node: LintExpression | { readonly type: string }): boolean {
  switch (node.type) {
    case "Identifier":
      return "name" in node && node.name === "undefined"
    case "Literal":
      return "raw" in node && node.raw === "null"
    case "ArrayExpression":
      return "elements" in node && node.elements.length === 0
    default:
      return false
  }
}
