import { globalReferenceVisitors } from "./global-reference.ts"
import type { LintRule } from "./lint-rule.ts"

const NAMES = new Set([
  "document",
  "window",
  "navigator",
  "localStorage",
]) satisfies ReadonlySet<string>

export const browserDomainGlobal = {
  meta: {
    type: "problem",
    messages: {
      browserDomainGlobal:
        "browser の domain/ は document・window・navigator・localStorage を参照しない。値と窓口は引数で受ける",
    },
    schema: [],
  },
  create(context) {
    return globalReferenceVisitors(context, NAMES, (node) => {
      context.report({ node, messageId: "browserDomainGlobal" })
    })
  },
} satisfies LintRule
