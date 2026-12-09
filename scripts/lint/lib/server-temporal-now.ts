import type { LintNode, LintRule } from "./lint-rule.ts"

const SERVER_CLOCK_READERS = new Set([
  "createServerClock",
  "timeZoneId",
]) satisfies ReadonlySet<string>

export const serverTemporalNow = {
  meta: {
    type: "problem",
    messages: {
      serverTemporalNow:
        "Temporal.Now を読むのは createServerClock と timeZoneId の中だけ。今日の日付は引数の時計から導く",
    },
    schema: [],
  },
  create(context) {
    return {
      MemberExpression(node) {
        if (
          !node.computed &&
          node.object.type === "Identifier" &&
          node.object.name === "Temporal" &&
          node.property.type === "Identifier" &&
          node.property.name === "Now" &&
          !isInServerClockReader(node)
        ) {
          context.report({ node, messageId: "serverTemporalNow" })
        }
      },
    }
  },
} satisfies LintRule

function isInServerClockReader(node: LintNode): boolean {
  for (let ancestor = node.parent; ancestor !== null; ancestor = ancestor.parent) {
    if (ancestor.type === "FunctionDeclaration") {
      return SERVER_CLOCK_READERS.has(ancestor.id?.name ?? "")
    }
  }
  return false
}
