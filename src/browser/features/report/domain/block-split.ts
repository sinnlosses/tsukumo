import { fencedLineFlags } from "../../../../shared/report/report-fence.ts"

// 書きかけの本文を、空行を境にした塊へ割る。呼び出し側が塊ごとに `Markdown` を独立して描き、変わらない塊は `memo` で描き直さない。
//
// 塊をまたぐ Markdown の参照は成立しない。
// 脚注（`[^1]`）は参照と定義が別の塊に落ちると記号のまま出るので、空行を挟まず同じ塊に書いたときだけ成立する（目視で確認済み）。
// 記法（`REPORT_NOTATION_PROMPT`）が脚注を名乗っていないのはこのため。

/**
 * 通してよい HTML（`REPORT_SANITIZE_SCHEMA`）のうち、閉じタグが必須で中身を囲む要素。
 * ここに載っている要素の中では空行で割らない（`<details>` の中で表や箇条書きを使うには、CommonMark の規則で空行が要るため）。
 *
 * 閉じタグを省ける要素（`p` / `li` / `dt` / `dd` / `tr` / `td` / `th` / `thead` / `tbody`）は入れない。
 * 省略された閉じタグを待ち続けると、以降ずっと割れなくなる。
 */
const HTML_BLOCK_TAG_NAMES: ReadonlySet<string> = new Set([
  "div",
  "details",
  "summary",
  "section",
  "article",
  "aside",
  "figure",
  "figcaption",
  "blockquote",
  "table",
  "dl",
  "ul",
  "ol",
  "pre",
  "svg",
  "g",
  "defs",
  "marker",
])

/** 行の中のタグ。属性値に `>` を含む書き方（`title="a > b"`）は数えられない。 */
const HTML_TAG_PATTERN = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^<>]*?)?(\/?)>/g

/** 行頭（インデント3つまで）で始まる開きタグ。CommonMark が HTML ブロックと見なす形に合わせる。 */
const HTML_BLOCK_START_PATTERN = /^ {0,3}<([a-zA-Z][a-zA-Z0-9-]*)/

/** 行頭（インデント3つまで）の並びの項目。CommonMark の番号つき・箇条書きの印に合わせる。 */
const ORDERED_ITEM_PATTERN = /^ {0,3}\d{1,9}[.)](?:\s|$)/
const BULLET_ITEM_PATTERN = /^ {0,3}[-*+](?:\s|$)/

type ListKind = "ordered" | "bullet" | "none"

/** コードスパン（`` `…` ``）。中に書かれたタグは文字であって要素ではない。 */
const CODE_SPAN_PATTERN = /`[^`]*`/g

/**
 * フェンス付きコードブロックと HTML ブロックの中の空行では割らない。
 * 閉じていないもの（ターンの本文が途中で切れた等）は最後の塊の中に閉じるので、続きの行が表や見出しに化けたり、`<details>` の中身が外へこぼれたりしない。
 */
export function splitReportBlocks(markdown: string): readonly string[] {
  const lines = markdown.replaceAll("\r\n", "\n").split("\n")
  const blocks: string[] = []
  let current: string[] = []
  const fenced = fencedLineFlags(lines)
  let htmlDepth = 0
  let list: ListKind = "none"

  for (const [index, line] of lines.entries()) {
    const inFence = fenced[index] === true
    if (!inFence && (htmlDepth > 0 || startsHtmlBlock(line))) {
      htmlDepth = Math.max(0, htmlDepth + htmlBlockDepthDelta(line))
    }
    if (!inFence) {
      list = listKindAfter(line, list)
    }

    if (line.trim() === "" && !inFence && htmlDepth === 0) {
      if (
        continuesList(
          list,
          lines.slice(index + 1).find((next) => next.trim() !== ""),
        )
      ) {
        current.push(line)
        continue
      }
      list = "none"
      if (current.length > 0) {
        blocks.push(current.join("\n"))
        current = []
      }
      continue
    }
    current.push(line)
  }
  if (current.length > 0) {
    blocks.push(current.join("\n"))
  }

  return blocks
}

/**
 * 並びの中の空行のあとに、字下げした項目の続きか、番号つきの並びの次の項目が来るか。
 * 塊に割ると、項目の中のコードブロックが項目の外へ出て、番号つきの並びは塊ごとに 1 から振り直される。
 * 箇条書きどうしは番号が無いので、今までどおり空行で別の並びに割る。
 */
function continuesList(list: ListKind, next?: string): boolean {
  if (list === "none" || next === undefined) {
    return false
  }

  return /^\s/.test(next) || (list === "ordered" && ORDERED_ITEM_PATTERN.test(next))
}

/** 行が並びの項目なら、その並びの種類。項目でない行は、いま開いている並びのまま。 */
function listKindAfter(line: string, open: ListKind): ListKind {
  if (ORDERED_ITEM_PATTERN.test(line)) {
    return "ordered"
  }

  return BULLET_ITEM_PATTERN.test(line) ? "bullet" : open
}

function startsHtmlBlock(line: string): boolean {
  const name = HTML_BLOCK_START_PATTERN.exec(line)?.[1]

  return name !== undefined && HTML_BLOCK_TAG_NAMES.has(name.toLowerCase())
}

/** 1行の中で開いた数から閉じた数を引く。自己閉じタグ（`<rect />`）は開きに数えない。 */
function htmlBlockDepthDelta(line: string): number {
  return [...line.replaceAll(CODE_SPAN_PATTERN, "").matchAll(HTML_TAG_PATTERN)]
    .filter((tag) => HTML_BLOCK_TAG_NAMES.has((tag[2] ?? "").toLowerCase()))
    .reduce((depth, tag) => {
      if (tag[1] === "/") {
        return depth - 1
      }

      return tag[3] === "/" ? depth : depth + 1
    }, 0)
}
