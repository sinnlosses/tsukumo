import { globalReferenceVisitors } from "./global-reference.ts"
import type { LintRule } from "./lint-rule.ts"

const NAMES = new Set(["document", "window", "localStorage"]) satisfies ReadonlySet<string>

export const sharedBrowserGlobal = {
  meta: {
    type: "problem",
    messages: {
      sharedBrowserGlobal:
        "shared は document・window・localStorage に触らない。両側から読まれるので、ブラウザの大域は引数で受ける",
    },
    schema: [],
  },
  create(context) {
    return globalReferenceVisitors(context, NAMES, (node) => {
      context.report({ node, messageId: "sharedBrowserGlobal" })
    })
  },
} satisfies LintRule
