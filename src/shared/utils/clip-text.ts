import { splitGraphemes } from "./grapheme.ts"

/** 文字列の先頭と、上限を超えて落とした字数（コードポイントの単位。超えていなければ 0）。 */
export type ClippedText = { readonly head: string; readonly omittedLength: number }

/** 数える単位はコードポイントのまま、切る位置だけ書記素の境目にそろえる。 */
export function clipText(text: string, maxLength: number): ClippedText {
  const total = [...text].length
  if (total <= maxLength) {
    return { head: text, omittedLength: 0 }
  }

  let head = ""
  let used = 0
  for (const grapheme of splitGraphemes(text)) {
    const length = [...grapheme].length
    if (used + length > maxLength) {
      break
    }
    head += grapheme
    used += length
  }
  return { head, omittedLength: total - used }
}

export function clipWithEllipsis(text: string, maxLength: number): string {
  const { head, omittedLength } = clipText(text, maxLength)
  return omittedLength === 0 ? head : `${head}…`
}
