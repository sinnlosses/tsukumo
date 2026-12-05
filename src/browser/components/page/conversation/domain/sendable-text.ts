/**
 * 入力欄の文から送る文を作る。空白とゼロ幅文字（U+200B・U+200C・U+200D・U+2060）だけなら送れないので `undefined`。
 * 送る文は、先頭の空行と末尾の空白を落とす。1行目の字下げは残す。
 * `String.prototype.trim` はゼロ幅文字を空白とみなさない。
 */
export function sendableText(text: string): string | undefined {
  const chars = [...text]
  const first = chars.findIndex(isShown)
  if (first === -1) {
    return undefined
  }
  const firstLineStart = chars.lastIndexOf("\n", first) + 1
  return chars.slice(firstLineStart, chars.findLastIndex(isShown) + 1).join("")
}

function isShown(char: string): boolean {
  return !BLANK.test(char)
}

const BLANK = /^[\s\u{200B}-\u{200D}\u{2060}]$/u
