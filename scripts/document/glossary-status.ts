// 用語集の「英語識別子（予定）」の識別子が src/ に入ったとき、項目の見出しを「英語識別子」（確定）へ上げる純粋関数。

import type { SourceTable } from "../shared/source-table.ts"

const PLANNED_HEAD = /^- \*\*英語識別子（予定）\*\*: (.*)$/u
const CONTINUATION = /^ {2}\S/u

/** `src/` の表から、`appearsIn` が当てる文字列を作る。 */
export function sourceCorpusOf(table: SourceTable): string {
  return [...Object.keys(table), ...Object.values(table)].join("\n")
}

/**
 * 「英語識別子（予定）」の項目のうち、識別子がすべて src/ に当たり、小文字だけの1語でない識別子を含むものを確定へ上げる。
 * 一部しか当たらない項目は、人が判断するので触らない。
 */
export function promotePlannedIdentifiers(text: string, corpus: string): string {
  const lines = text.split("\n")
  return lines
    .map((line, index) => {
      const words = plannedWordsAt(lines, index)
      const promotable =
        words.some((word) => !/^[a-z]+$/.test(word)) &&
        words.every((word) => appearsIn(corpus, word))
      return promotable ? line.replace("英語識別子（予定）", "英語識別子") : line
    })
    .join("\n")
}

/**
 * 「英語識別子（予定）」の項目のうち、小文字だけの1語でない識別子が src/ に当たるのに、ほかの識別子が当たらない（確定へ上げられない）ものの見出しの行を返す。
 * 生成は触らないので、人が項目を直すか識別子を src/ に入れる。
 */
export function partiallyAppearingPlanned(text: string, corpus: string): readonly string[] {
  const lines = text.split("\n")
  return lines.flatMap((line, index) => {
    const words = plannedWordsAt(lines, index)
    const partial =
      words.some((word) => !/^[a-z]+$/.test(word) && appearsIn(corpus, word)) &&
      !words.every((word) => appearsIn(corpus, word))
    return partial ? [line] : []
  })
}

/** 識別子の綴りが src/ の本文（パスと中身をつないだ文字列）に当たるか。camelCase・PascalCase・kebab-case の揺れは同じ語として当てる。 */
export function appearsIn(corpus: string, word: string): boolean {
  const kebab = word.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()
  const pascal = `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`
  return [...new Set([word, pascal, kebab])].some((spelling) =>
    new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(spelling)}(?![A-Za-z0-9_])`).test(corpus),
  )
}

/** `=` の後ろの値と「移行前は」の直後の旧い名は、識別子に数えない。 */
export function wordsOfIdentifierText(text: string): readonly string[] {
  if (/^(なし|使わない)/.test(text)) {
    return []
  }
  const beforeEqual = (text.split("=")[0] ?? "").replace(/移行前は\s*`[^`]+`/g, "")
  return [...beforeEqual.matchAll(/`([^`]+)`/g)].flatMap((match) =>
    (match[1] ?? "").split(/[.()<>…\s]+/).filter((word) => /^[A-Za-z_][\w-]*$/.test(word)),
  )
}

export function continuationOf(lines: readonly string[], headIndex: number): readonly string[] {
  const rest = lines.slice(headIndex + 1)
  const end = rest.findIndex((next) => !CONTINUATION.test(next))
  return end === -1 ? rest : rest.slice(0, end)
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function plannedWordsAt(lines: readonly string[], index: number): readonly string[] {
  const head = PLANNED_HEAD.exec(lines[index] ?? "")
  if (head === null) {
    return []
  }
  return wordsOfIdentifierText(
    [head[1] ?? "", ...continuationOf(lines, index).map((next) => next.trim())].join(" "),
  )
}
