import {
  MAX_PROMPT_PASTES,
  MAX_PROMPT_TEXT_LENGTH,
} from "../../../../../shared/contract/session.ts"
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

/**
 * 貼り付けた文のうち、送る文に残っているもの（前後の空白は照らさない）。
 * 契約の件数と字数の和の上限を超える分は飛ばす。
 */
export function sendablePastes(pastes: readonly string[], text: string): readonly string[] {
  return pastes.reduce<{ readonly picked: readonly string[]; readonly length: number }>(
    ({ picked, length }, paste) => {
      const body = paste.trim()
      const fits =
        picked.length < MAX_PROMPT_PASTES && length + paste.length <= MAX_PROMPT_TEXT_LENGTH
      return body !== "" && text.includes(body) && fits
        ? { picked: [...picked, paste], length: length + paste.length }
        : { picked, length }
    },
    { picked: [], length: 0 },
  ).picked
}

function isShown(grapheme: string): boolean {
  return !isBlankText(grapheme)
}
