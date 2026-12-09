import { posix } from "node:path"

import { commentLines } from "./comment-line.ts"
import type { LintRule } from "./lint-rule.ts"

// 配置先そのものを検査するテストの配置先で、コメントに出るパスは指し先ではなく検査の中身。
const SOURCE_FILE_NAME_EXEMPT = "test/architecture/"

// ディレクトリつき・相対パスつきのファイル名も1つとして拾う。
const SOURCE_FILE_NAME = /[\w./@-]*[\w-]\.tsx?(?![\w.])/g

// 指し先ではないもの。
// 型定義（外部パッケージのもの）、先頭が `.` の接尾辞（`.test.ts` のような形の話）、
// 扱うデータの形を示す例のパス（名前を foo / bar / baz にする約束）。
const NOT_A_POINTER = /\.d\.ts$|^\.[a-z]|(?:^|\/)(?:foo|bar|baz)\.tsx?$/

// コマンドとして打つ形（`node` や `pnpm run` のあとのスクリプト）は、指し先ではなく打つ文字列。
const COMMAND_PREFIX = /\b(?:node|pnpm(?: run)?) $/

export const commentSourceFileName = {
  meta: {
    type: "problem",
    messages: {
      commentSourceFileName:
        "コメントでソースファイル名（{{name}}）を指さない。コードはシンボルの名前で指す（docs/coding-standards/comment-reference-and-style.md「別の場所を指すとき」）",
    },
    schema: [],
  },
  create(context) {
    if (posix.relative(context.cwd, context.filename).startsWith(SOURCE_FILE_NAME_EXEMPT)) {
      return {}
    }
    return {
      Program() {
        for (const { text, start } of commentLines(context.sourceCode)) {
          for (const match of sourceFileNamesIn(text)) {
            context.report({
              loc: { line: start.line, column: start.column + match.index },
              messageId: "commentSourceFileName",
              data: { name: match[0] },
            })
          }
        }
      },
    }
  },
} satisfies LintRule

/** 行の中の、指し先としてのソースファイル名。「」の中（正典の句の引用）は見ない。 */
function sourceFileNamesIn(line: string): readonly RegExpExecArray[] {
  return [...line.matchAll(SOURCE_FILE_NAME)]
    .filter((match) => !NOT_A_POINTER.test(match[0]))
    .filter((match) => !COMMAND_PREFIX.test(line.slice(0, match.index)))
    .filter((match) => !isInsideQuote(line.slice(0, match.index)))
}

function isInsideQuote(before: string): boolean {
  const opens = before.split("「").length - 1
  const closes = before.split("」").length - 1
  return opens > closes
}
