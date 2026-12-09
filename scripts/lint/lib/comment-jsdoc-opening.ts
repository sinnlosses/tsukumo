import type { LintRule } from "./lint-rule.ts"

export const commentJsdocOpening = {
  meta: {
    type: "problem",
    messages: {
      commentJsdocOpening:
        "複数行の JSDoc は `/**` だけの行で書き出す（docs/coding-standards/comment-reference-and-style.md「書き方は3つ守る」）",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (
            comment.type === "Block" &&
            comment.value.includes("\n") &&
            /^\* \S/.test(comment.value)
          ) {
            context.report({ node: comment, messageId: "commentJsdocOpening" })
          }
        }
      },
    }
  },
} satisfies LintRule
