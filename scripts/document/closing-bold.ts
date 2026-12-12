// CommonMark の構文木で、太字にならずに文字のまま残った `**` の行を拾う純粋関数。
// コードのフェンス・inline code の中の `**` と、`\*\*` と書いたエスケープは拾わない。
// remark-cjk-friendly は付けず、GitHub 相当の読み方で判定する。

import remarkGfm from "remark-gfm"
import remarkParse from "remark-parse"
import { unified } from "unified"
import { visit } from "unist-util-visit"

const UNESCAPED_BOLD_MARK = /(?<!\\)\*\*/gu
const INLINE_CODE = /(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)/gu
const BLANK_OR_EDGE = /^\s?$/u
const PUNCTUATION = /^[\p{P}\p{S}]$/u
// 段落を切る・包む記法（リスト・見出し・引用・表・リンク・HTML・インデント）が行にあるか。太字の範囲がそこで切れるので構文木に回す。
const BLOCK_OR_INLINE_BOUNDARY = /^(?:\s*(?:[-+>#|]|\d+[.)]|=+\s*$)|\s{4,}|\t)|[[\]<|]/u

/** 太字が閉じない行1つ。 */
export type UnclosedBold = {
  /** 行（1始まり）。 */
  readonly line: number
  /** 行の本文。 */
  readonly text: string
}

const processor = unified().use(remarkParse).use(remarkGfm)

/** 本文から、太字が閉じない行をすべて拾う。 */
export function findUnclosedBold(text: string): UnclosedBold[] {
  if (!text.includes("**") || isCleanlyPaired(text)) return []
  const lines = text.split("\n")
  const badLines = new Set<number>()
  visit(processor.parse(text), "text", (node) => {
    const { start, end } = node.position ?? {}
    if (start?.offset === undefined || end?.offset === undefined) return
    const raw = text.slice(start.offset, end.offset)
    for (const match of raw.matchAll(UNESCAPED_BOLD_MARK)) {
      badLines.add(start.line + raw.slice(0, match.index).split("\n").length - 1)
    }
  })
  return [...badLines]
    .toSorted((a, b) => a - b)
    .map((line) => ({ line, text: lines[line - 1] ?? "" }))
}

/** 太字が閉じない行1つを、一覧に出す1行にする。 */
export function formatUnclosedBold(path: string, found: UnclosedBold): string {
  return `${path}:${found.line}: ${found.text.trim()}`
}

/**
 * 構文解析なしで「開きと閉じが同じ段落の中で交互に並び、どれも迷わず働く」と言い切れる本文か。
 * 言い切れないもの（コードの範囲が読み切れない行・3連以上の `*`・行をまたぐ開き）は false にして、構文木に回す。
 * 隣の字は、行の端を空文字で表す。
 */
function isCleanlyPaired(text: string): boolean {
  let open = false
  let inFence = false
  for (const line of text.split("\n")) {
    if (open) return false
    if (/^\s*(?:```|~~~)/u.test(line)) {
      inFence = !inFence
      continue
    }
    if (line.trim() === "") continue
    if (!inFence && line.split("`").length % 2 === 0) return false
    if (!inFence && line.includes("**") && BLOCK_OR_INLINE_BOUNDARY.test(line)) return false
    if (!line.includes("**")) continue
    if (inFence || /\*\*\*/u.test(line) || /^\s*\*\s/u.test(line)) return false
    const visible = line.replaceAll(
      INLINE_CODE,
      (_all, fence: string, body: string) => `${fence}${"x".repeat(body.length)}${fence}`,
    )
    for (const match of visible.matchAll(UNESCAPED_BOLD_MARK)) {
      const before = visible.charAt(match.index - 1)
      const after = visible.charAt(match.index + 2)
      if (open ? !canClose(before, after) : !canOpen(before, after)) return false
      open = !open
    }
  }
  return !open
}

/** 開きとして働けるか（右が空白でなく、右が約物なら左が空白か約物）。 */
function canOpen(before: string, after: string): boolean {
  if (BLANK_OR_EDGE.test(after)) return false
  return !PUNCTUATION.test(after) || BLANK_OR_EDGE.test(before) || PUNCTUATION.test(before)
}

/** 閉じとして働けるか（左が空白でなく、左が約物なら右が空白か約物）。 */
function canClose(before: string, after: string): boolean {
  if (BLANK_OR_EDGE.test(before)) return false
  return !PUNCTUATION.test(before) || BLANK_OR_EDGE.test(after) || PUNCTUATION.test(after)
}
