import type { LintRule } from "./lint-rule.ts"

export const commentJsdocOpening = {
  meta: {
    type: "problem",
    messages: {
      commentJsdocOpening:
        "複数行の JSDoc は `/**` だけの行で書き出す（docs/coding-standards/comment-reference-and-style.md「書き方は3つ守る」）",
    },
    schema: [],
    fixable: "code",
  },
  create(context) {
    const { sourceCode } = context
    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          if (
            comment.type === "Block" &&
            comment.value.includes("\n") &&
            /^\* \S/.test(comment.value)
          ) {
            const lineStart = sourceCode.text.lastIndexOf("\n", comment.start - 1) + 1
            const indent = sourceCode.text.slice(lineStart, comment.start)
            context.report({
              node: comment,
              messageId: "commentJsdocOpening",
              fix:
                indent.trim() === ""
                  ? (fixer) =>
                      fixer.replaceTextRange(
                        [comment.start + 3, comment.start + 4],
                        `\n${indent} * `,
                      )
                  : undefined,
            })
          }
        }
      },
    }
  },
} satisfies LintRule
