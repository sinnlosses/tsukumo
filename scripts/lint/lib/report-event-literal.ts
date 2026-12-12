import type { LintRule } from "./lint-rule.ts"

export const reportEventLiteral = {
  meta: {
    type: "problem",
    messages: {
      reportEventLiteral: "`reportEvent`（test/fixture/report-event.ts）から作る",
    },
    schema: [],
  },
  create(context) {
    return {
      ObjectExpression(node) {
        node.properties.forEach((property, index) => {
          const next = node.properties[index + 1]
          if (
            property.type === "Property" &&
            next?.type === "Property" &&
            property.key.type === "Identifier" &&
            property.key.name === "kind" &&
            property.value.type === "Literal" &&
            property.value.value === "report" &&
            next.key.type === "Identifier" &&
            next.key.name === "toolUseId"
          ) {
            context.report({ node: property, messageId: "reportEventLiteral" })
          }
        })
      },
    }
  },
} satisfies LintRule
