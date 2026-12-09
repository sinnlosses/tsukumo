import type { LintComment, LintRule } from "./lint-rule.ts"

type LinkHead = {
  readonly head: string
  readonly index: number
}

const LINK_NAME = /\{@link\s+([^}\s|]+)/g

export const commentLinkTarget = {
  meta: {
    type: "problem",
    messages: {
      commentLinkTarget:
        "`{@link}` の名前の頭（{{name}}）がこのファイルのコードに現れない。宣言か import のある名前を指す（docs/coding-standards/comment-reference-and-style.md「別の場所を指すとき」）",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        const { sourceCode } = context
        const comments = sourceCode.getAllComments()
        const code = codeOutside(sourceCode.text, comments)
        for (const comment of comments) {
          for (const { head, index } of linkHeadsIn(comment)) {
            if (!appearsAsWord(code, head)) {
              context.report({
                loc: sourceCode.getLocFromIndex(comment.start + "/*".length + index),
                messageId: "commentLinkTarget",
                data: { name: head },
              })
            }
          }
        }
      },
    }
  },
} satisfies LintRule

function codeOutside(text: string, comments: readonly LintComment[]): string {
  const gapStarts = [0, ...comments.map((comment) => comment.end)]
  const gapEnds = [...comments.map((comment) => comment.start), text.length]
  return gapStarts.map((from, index) => text.slice(from, gapEnds[index])).join(" ")
}

// import() の形はファイルの外を指すので見ない。
function linkHeadsIn(comment: LintComment): readonly LinkHead[] {
  return [...comment.value.matchAll(LINK_NAME)].flatMap((match) => {
    const name = match[1]
    if (name === undefined || name.startsWith("import(")) {
      return []
    }
    return [{ head: name.split(".")[0] ?? name, index: match.index }]
  })
}

function appearsAsWord(code: string, word: string): boolean {
  return new RegExp(`(?<![\\w$])${word.replaceAll("$", "\\$")}(?![\\w$])`).test(code)
}
