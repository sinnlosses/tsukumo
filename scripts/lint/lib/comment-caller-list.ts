import { commentLines } from "./comment-line.ts"
import type { LintRule } from "./lint-rule.ts"

const CALLER_LIST_IN_PARENS =
  /（`[^`]+`(?:\s*[・、と/]\s*`[^`]+`)*\s*(?:(?:が|から)(?:呼ぶ|使う|呼び出す)|に(?:呼ばれる|使われる))）/

export const commentCallerList = {
  meta: {
    type: "problem",
    messages: {
      commentCallerList:
        "コメントの括弧に呼ぶ側・使う側を並べない（docs/coding-standards/comment-reference-and-style.md「別の場所を指すとき」）",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const { text, start } of commentLines(context.sourceCode)) {
          if (CALLER_LIST_IN_PARENS.test(text)) {
            context.report({ loc: start, messageId: "commentCallerList" })
          }
        }
      },
    }
  },
} satisfies LintRule
