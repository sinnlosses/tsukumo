import { commentLines } from "./comment-line.ts"
import type { LintRule } from "./lint-rule.ts"

const NUMBERED_SECTION_REFERENCE =
  /(?<![\w/.-])(?:docs\/[a-z0-9-]+(?:\/[a-z0-9-]+)*|CLAUDE|README)\.md`?[ \t]*(?:\d+(?:\.\d+)*章?|原則\d+)(?![\w.])/

export const commentNumberedSection = {
  meta: {
    type: "problem",
    messages: {
      commentNumberedSection:
        "コメントで正典の節を番号で指さない。節は「句」で指す（docs/coding-standards/comment-reference-and-style.md「別の場所を指すとき」）",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const { text, start } of commentLines(context.sourceCode)) {
          if (NUMBERED_SECTION_REFERENCE.test(text)) {
            context.report({ loc: start, messageId: "commentNumberedSection" })
          }
        }
      },
    }
  },
} satisfies LintRule
