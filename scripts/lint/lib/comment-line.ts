import type { LintSourceCode } from "./lint-rule.ts"

export type CommentLine = {
  readonly text: string
  readonly start: { readonly line: number; readonly column: number }
}

/** コメントの字面を、区切りの記号（`//`・`/*`・`*`・`*\/`）を含めたまま物理行に割る。 */
export function commentLines(sourceCode: LintSourceCode): readonly CommentLine[] {
  return sourceCode
    .getAllComments()
    .filter((comment) => comment.type !== "Shebang")
    .flatMap((comment) =>
      sourceCode.text
        .slice(comment.start, comment.end)
        .split("\n")
        .map((text, index) => ({
          text,
          start: {
            line: comment.loc.start.line + index,
            column: index === 0 ? comment.loc.start.column : 0,
          },
        })),
    )
}
