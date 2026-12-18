import { commentLines } from "./comment-line.ts"
import type { LintRule } from "./lint-rule.ts"

const COMMENT_EMPHASIS = /\*\*[^*]+\*\*/
const COMMENT_EMPHASIS_EVERY = new RegExp(COMMENT_EMPHASIS, "g")

export const commentEmphasis = {
  meta: {
    type: "problem",
    messages: {
      commentEmphasis:
        "コメントに Markdown の強調を使わない（docs/coding-standards/comment-reference-and-style.md「書き方は3つ守る」）",
    },
    schema: [],
    fixable: "code",
  },
  create(context) {
    const { sourceCode } = context
    return {
      Program() {
        for (const { text, start } of commentLines(sourceCode)) {
          if (COMMENT_EMPHASIS.test(text)) {
            const lineOffset = sourceCode.getIndexFromLoc(start)
            context.report({
              loc: start,
              messageId: "commentEmphasis",
              fix: (fixer) =>
                [...text.matchAll(COMMENT_EMPHASIS_EVERY)].flatMap((matched) => {
                  const from = lineOffset + matched.index
                  return [
                    fixer.removeRange([from, from + 2]),
                    fixer.removeRange([from + matched[0].length - 2, from + matched[0].length]),
                  ]
                }),
            })
          }
        }
      },
    }
  },
} satisfies LintRule
