import { commentLines } from "./comment-line.ts"
import type { LintRule } from "./lint-rule.ts"

const COMMENT_EMPHASIS = /\*\*[^*]+\*\*/

export const commentEmphasis = {
  meta: {
    type: "problem",
    messages: {
      commentEmphasis:
        "コメントに Markdown の強調を使わない（docs/coding-standards/comment-reference-and-style.md「書き方は3つ守る」）",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const { text, start } of commentLines(context.sourceCode)) {
          if (COMMENT_EMPHASIS.test(text)) {
            context.report({ loc: start, messageId: "commentEmphasis" })
          }
        }
      },
    }
  },
} satisfies LintRule
