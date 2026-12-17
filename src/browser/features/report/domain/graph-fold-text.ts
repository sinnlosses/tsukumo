// 折り返し配置の字の幅の見積もりと、見積もりの幅での行の折り方。ブラウザで測らずに座標を決めるための近似。

import { sumBy } from "remeda"

/** 字の幅の見積もり。全角は字の大きさ、半角はその 0.6 倍。 */
export function textWidth(text: string, fontSize: number): number {
  return sumBy([...text], (char) => charWidth(char, fontSize))
}

/**
 * 見積もりの幅で行を折る。半角の語（空白で区切る）は途中で割らない。
 * ただし1語で `maxWidth` を越える語（空白の無い識別子）は、区切りの記号と大文字の前で割り、それでも越える部分は字の単位で割る。
 */
export function wrapped(text: string, fontSize: number, maxWidth: number): readonly string[] {
  if (text === "") {
    return []
  }
  const lines: string[] = []
  let current = ""
  const pieces = piecesOf(text).flatMap((piece) =>
    textWidth(piece.trimEnd(), fontSize) > maxWidth
      ? splitWord(piece, fontSize, maxWidth)
      : [piece],
  )
  for (const piece of pieces) {
    const next = current + piece
    if (current !== "" && !CLINGING.test(piece) && textWidth(next.trimEnd(), fontSize) > maxWidth) {
      lines.push(current.trimEnd())
      current = piece.trimStart()
    } else {
      current = next
    }
  }
  if (current.trim() !== "") {
    lines.push(current.trimEnd())
  }
  return lines
}

/** 幅を越える1語を、記号の後ろ・小文字に続く大文字の前で割り、それでも越える部分を字の単位で割る。 */
function splitWord(word: string, fontSize: number, maxWidth: number): readonly string[] {
  return word
    .split(/(?<=[./_\-(),:[\]])|(?<=[a-z0-9])(?=[A-Z])/u)
    .filter((part) => part !== "")
    .flatMap((part) => (textWidth(part.trimEnd(), fontSize) > maxWidth ? [...part] : [part]))
}

const WORD_SEGMENTER = new Intl.Segmenter("ja", { granularity: "word" })

/** 行頭に来させない1字（助詞・区切りの記号）。前の語と同じ行に残し、1字ぶんは幅を越えてもよい。 */
const CLINGING = /^[のをはがにでともへやか、。，．・）」』】]$/u

/**
 * 折ってよい切れ目で分けた字の並び。全角の語は語の単位、半角は空白の後ろで切る。
 * 語が最大幅を越えるときは呼ぶ側が字の単位まで割る。
 */
function piecesOf(text: string): readonly string[] {
  const pieces: string[] = []
  let half = ""
  const flush = (): void => {
    if (half !== "") {
      pieces.push(half)
      half = ""
    }
  }
  for (const { segment } of WORD_SEGMENTER.segment(text)) {
    if (![...segment].some(isFullWidth)) {
      for (const char of segment) {
        half += char
        if (/\s/u.test(char)) {
          flush()
        }
      }
      continue
    }
    flush()
    pieces.push(segment)
  }
  flush()
  return pieces
}

function charWidth(char: string, fontSize: number): number {
  return isFullWidth(char) ? fontSize : fontSize * 0.6
}

function isFullWidth(char: string): boolean {
  return (char.codePointAt(0) ?? 0) > 0x2e7f
}
