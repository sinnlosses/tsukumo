import type { LintRule } from "./lint-rule.ts"

export const commentLinkInLine = {
  meta: {
    type: "problem",
    messages: {
      commentLinkInLine:
        "`//` の中に `{@link}` を書かない。エディタが解決するのは JSDoc の中だけ（docs/coding-standards/comment-reference-and-style.md「別の場所を指すとき」）",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === "Line" && /\{@link\b/.test(comment.value)) {
            context.report({ node: comment, messageId: "commentLinkInLine" })
          }
        }
      },
    }
  },
} satisfies LintRule
