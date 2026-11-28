// 課題の本文から、終えたタスクの「着手前の状況」の1文を取り出す純粋関数。
// 本文の節の名前には依存せず、最初の地の文だけを見る。

const MAX_BEFORE_STATE_CODE_POINTS = 120
const LIST_MARKER = /^(?:[-*+>]\s+|\d+\.\s+)/
const CODE_FENCE = "```"

/**
 * 本文（`description`）の最初の地の文の1文。
 * 空行・`#` で始まる行・`|` で始まる行・コードの囲いの行とその中を飛ばし、最初に残った行の頭の箇条の記号を外して、最初の「。」までを取る（無ければ行全体）。
 * 120字（コードポイント）を超えたら 120字で切って「…」を付ける。地の文の行が無ければ空文字列。
 */
export function beforeState(description: string): string {
  let inFence = false
  for (const raw of description.split("\n")) {
    const line = raw.trim()
    if (line.startsWith(CODE_FENCE)) {
      inFence = !inFence
      continue
    }
    if (inFence || line === "" || line.startsWith("#") || line.startsWith("|")) {
      continue
    }
    const sentence = firstSentenceOf(line.replace(LIST_MARKER, "").trim())
    if (sentence !== "") {
      return clipped(sentence)
    }
  }
  return ""
}

function firstSentenceOf(line: string): string {
  const end = line.indexOf("。")
  return end === -1 ? line : line.slice(0, end + 1)
}

function clipped(sentence: string): string {
  const codePoints = [...sentence]
  return codePoints.length > MAX_BEFORE_STATE_CODE_POINTS
    ? `${codePoints.slice(0, MAX_BEFORE_STATE_CODE_POINTS).join("")}…`
    : sentence
}
