import { isBlankText } from "../../../../../shared/utils/blank-text.ts"

const SEGMENTER = new Intl.Segmenter(undefined, { granularity: "grapheme" })

/**
 * 入力欄の文から送る文を作る。空白と見えない字（`isBlankText` の規則）だけなら送れないので `undefined`。
 * 送る文は、先頭の空行と末尾の空白を落とす。1行目の字下げは残す。
 * 前後を削るのは書記素の単位。字の単位で削ると、末尾の é の結合文字や絵文字の異体字セレクタまで落ちる。
 */
export function sendableText(text: string): string | undefined {
  const graphemes = Array.from(SEGMENTER.segment(text), (s) => s.segment)
  const first = graphemes.findIndex(isShown)
  if (first === -1) {
    return undefined
  }
  const firstLineStart = graphemes.lastIndexOf("\n", first) + 1
  return graphemes.slice(firstLineStart, graphemes.findLastIndex(isShown) + 1).join("")
}

function isShown(grapheme: string): boolean {
  return !isBlankText(grapheme)
}
