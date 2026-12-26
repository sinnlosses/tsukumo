// 図の字の幅の見積もりと、見積もりの幅での行の折り方。ブラウザで測らずに座標を決めるための近似。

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
  const exceeds = (piece: string): boolean => textWidth(piece.trimEnd(), fontSize) > maxWidth
  const pieces = piecesOf(text).flatMap(({ text: piece, segments }) =>
    exceeds(piece)
      ? segments.flatMap((segment) =>
          exceeds(segment) ? splitWord(segment, fontSize, maxWidth) : [segment],
        )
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

/** 全角の字を含む、折らずに置きたい片。 */
export function fullWidthPieces(text: string): readonly string[] {
  return piecesOf(text)
    .map((piece) => piece.text.trim())
    .filter((piece) => [...piece].some(isFullWidth))
}

/** 全角の片のうち、いちばん広いものの幅。全角の片が無ければ 0。 */
export function widestFullWidthPieceWidth(text: string, fontSize: number): number {
  return Math.max(0, ...fullWidthPieces(text).map((piece) => textWidth(piece, fontSize)))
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

/** 折らずに置きたい字の片。`segments` は幅を越えるときに戻す切れ目。 */
type Piece = { readonly text: string; readonly segments: readonly string[] }

/** ひらがなだけの区切りと、末尾の `?` `!` の区切り。直前の全角の片と離さない。 */
const TRAILING = /^(?:\p{Script=Hiragana}+|[?!？！]+)$/u

/** この字で終わる片には、後ろの区切りをつながない。 */
const ENDS_WITH_PUNCTUATION = /\p{P}$/u

/**
 * 折ってよい切れ目で分けた字の並び。全角の語は語の単位（送り仮名と末尾の `?` `!` は前の語につなぐ）、半角は空白の後ろで切る。
 * 片が最大幅を越えるときは呼ぶ側が `segments`、字の単位の順に割る。
 */
function piecesOf(text: string): readonly Piece[] {
  const pieces: Piece[] = []
  let half = ""
  const flush = (): void => {
    if (half !== "") {
      pieces.push({ text: half, segments: [half] })
      half = ""
    }
  }
  for (const { segment } of WORD_SEGMENTER.segment(text)) {
    const previous = half === "" ? pieces.at(-1) : undefined
    if (
      previous !== undefined &&
      TRAILING.test(segment) &&
      [...previous.text].some(isFullWidth) &&
      !ENDS_WITH_PUNCTUATION.test(previous.text)
    ) {
      pieces[pieces.length - 1] = {
        text: previous.text + segment,
        segments: [...previous.segments, segment],
      }
      continue
    }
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
    pieces.push({ text: segment, segments: [segment] })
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
