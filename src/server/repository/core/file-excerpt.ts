// ファイルの字から、押せるパスの浮きに出す中身（`FileExcerpt`）を切り出す。ファイルは読まない。

import {
  type FileExcerpt,
  type FileExcerptLine,
  type FileExcerptScope,
  MAX_EXCERPT_LINE_LENGTH,
  MAX_EXCERPT_LINES,
  MAX_WHOLE_FILE_LINES,
} from "../../../shared/repository/file-excerpt.ts"
import { clipText } from "../../../shared/utils/clip-text.ts"

/** 1行を指したときに添える前後の行数。 */
const CONTEXT_LINES_AROUND_LINE = 3

/** 範囲を指したときに添える前後の行数。 */
const CONTEXT_LINES_AROUND_RANGE = 1

/**
 * {@link MAX_WHOLE_FILE_LINES} 行以下のファイルは、頼む範囲に関わらず全行を返す。
 * 超えたら、行番号の無い頼みには全行数だけを返す。
 * 行番号つきの頼みには、1行なら前後3行、範囲なら範囲の前後1行（どちらも {@link MAX_EXCERPT_LINES} 行まで）を全行数と返す。
 * ファイルの末尾を超えた分は切り詰め、指した行の頭が末尾を超えていたら行数に関わらず `out-of-range`。
 * 事前条件は `1 <= startLine <= endLine`（境界の zod が確かめてから渡す）。
 */
export function excerptLines(text: string, scope: FileExcerptScope): FileExcerpt {
  const lines = splitLines(text)
  if (scope.kind === "lines" && scope.startLine > lines.length) {
    return { kind: "out-of-range", lineCount: lines.length }
  }
  if (lines.length <= MAX_WHOLE_FILE_LINES) {
    return { kind: "whole-file", lines: numberedFrom(1, lines) }
  }
  if (scope.kind === "file") {
    return { kind: "too-many-lines", lineCount: lines.length }
  }
  const context =
    scope.startLine === scope.endLine ? CONTEXT_LINES_AROUND_LINE : CONTEXT_LINES_AROUND_RANGE
  const first = Math.max(1, scope.startLine - context)
  const last = Math.min(lines.length, scope.endLine + context, first + MAX_EXCERPT_LINES - 1)
  return {
    kind: "excerpt",
    lines: numberedFrom(first, lines.slice(first - 1, last)),
    lineCount: lines.length,
  }
}

/** 改行（`\n` と `\r\n`）で割る。末尾の改行の後ろは行に数えない。 */
function splitLines(text: string): readonly string[] {
  if (text === "") {
    return []
  }
  const lines = text.split(/\r?\n/)
  return lines.at(-1) === "" ? lines.slice(0, -1) : lines
}

function numberedFrom(first: number, lines: readonly string[]): readonly FileExcerptLine[] {
  return lines.map((line, index) => ({ number: first + index, ...truncateLine(line) }))
}

function truncateLine(line: string): { readonly text: string; readonly truncated: boolean } {
  // コードポイントは UTF-16 で2単位までなので、上限の2倍の単位を切れば上限のコードポイントは割らずに残る。
  const { head, omittedLength } = clipText(
    line.slice(0, MAX_EXCERPT_LINE_LENGTH * 2),
    MAX_EXCERPT_LINE_LENGTH,
  )
  return {
    text: head,
    truncated: omittedLength > 0 || line.length > MAX_EXCERPT_LINE_LENGTH * 2,
  }
}
