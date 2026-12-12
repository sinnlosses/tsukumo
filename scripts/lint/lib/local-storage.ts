import { globalReferenceVisitors } from "./global-reference.ts"
import type { LintRule } from "./lint-rule.ts"

const NAMES = new Set(["localStorage"]) satisfies ReadonlySet<string>

export const localStorageAccess = {
  meta: {
    type: "problem",
    messages: {
      localStorage:
        "localStorage を読み書きするのは browser/utils/local-preference.ts だけ。保存の鍵・壊れた値の畳み方・書けないときの扱いをそこに揃える",
    },
    schema: [],
  },
  create(context) {
    return globalReferenceVisitors(context, NAMES, (node) => {
      context.report({ node, messageId: "localStorage" })
    })
  },
} satisfies LintRule
