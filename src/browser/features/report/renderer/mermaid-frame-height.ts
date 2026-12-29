// mermaid の図を描き終わるまで枠に持たせる高さ（px）を、ソースから見積もる。
// 縦に流れる flowchart は段数、sequenceDiagram はメッセージの数と折り返した行数から寄せ、ほかは行数の目安に落とす。
// 係数は実測。flowchart は mermaid 11.15.0 の既定の配置（1段 98px）、sequenceDiagram は mermaid 13.0.0 に `SEQUENCE_SPACING` を渡した配置（1行のメッセージ 50px、折り返し1行 20px）。

import { sumBy, unique } from "remeda"

import { wrapped } from "../domain/graph-fold-text.ts"
import { SEQUENCE_SPACING } from "./mermaid-theme.ts"

/**
 * 描いた SVG を `<pre>` に差したときに SVG の高さへ足される分から、`<pre>` の上下の余白（16px）を引いたもの。
 * `min-height` は余白を含まない高さなので、余白を足し戻すと描いた後の高さに揃う。
 */
const FRAME_EXTRA_PX = 8
const FALLBACK_LINE_PX = 24
const FALLBACK_EXTRA_PX = 18

const RANK_PX = 98
const RANK_BASE_PX = -34
/** `<pre>` に差したあとの高さで測ったので、`FRAME_EXTRA_PX` は足さない。 */
const SEQUENCE_BASE_PX = 89
const SEQUENCE_MESSAGE_PX = 50
const SEQUENCE_WRAPPED_LINE_PX = 20
const SEQUENCE_FONT_PX = 16

const FLOW_HEAD = /^\s*(?:flowchart|graph)\b\s*(\w*)/
const FLOW_SKIPPED =
  /^\s*(?:%%|style\b|classDef\b|class\b|linkStyle\b|click\b|subgraph\b|end\b|direction\b)/
const FLOW_ARROW = /\s*(?:-->|---|-\.->|-\.-|==>|===)\s*(?:\|[^|]*\|)?\s*/
const SEQUENCE_PARTICIPANT = /^\s*(?:create\s+)?(?:participant|actor)\s+(.+?)(?:\s+as\s.*)?\s*$/
const SEQUENCE_NOTE = /^\s*note\s+(?:over|(?:left|right)\s+of)\s+([^:]+?)\s*:/i
const SEQUENCE_MESSAGE =
  /^\s*([^%]*?)\s*(?:<<)?(?:-->>|->>|--x|-x|--\)|-\))\s*[+-]?\s*([^:]*?)\s*:\s*(.*)$/
const LINE_BREAK = /<br\s*\/?>/i
const NODE_ID = /^\s*([\w-]+)/

export function mermaidFrameHeight(code: string): number {
  const lines = code.split("\n")
  const head = lines[0] ?? ""
  if (/^\s*sequenceDiagram\b/.test(head)) {
    const messages = sequenceMessages(lines.slice(1))
    if (messages.length > 0) {
      return SEQUENCE_BASE_PX + sumBy(messages, messageHeight)
    }
  }
  const flow = FLOW_HEAD.exec(head)
  if (flow !== null && !["LR", "RL"].includes(flow[1] ?? "")) {
    const ranks = flowRanks(lines.slice(1))
    if (ranks > 0) {
      return RANK_PX * ranks + RANK_BASE_PX + FRAME_EXTRA_PX
    }
  }
  return lines.length * FALLBACK_LINE_PX + FALLBACK_EXTRA_PX
}

/** 矢印1本。`distance` は両端の登場者が何列離れているか（自分への矢印は 0）。 */
type SequenceMessage = { readonly text: string; readonly distance: number }

function sequenceMessages(lines: readonly string[]): readonly SequenceMessage[] {
  const messages = lines.flatMap((line) => {
    const match = SEQUENCE_MESSAGE.exec(line)
    return match === null
      ? []
      : [{ from: match[1] ?? "", to: match[2] ?? "", text: match[3] ?? "" }]
  })
  const order = unique(lines.flatMap(participantsIn))
  return messages.map(({ from, to, text }) => ({
    text,
    distance: Math.abs(order.indexOf(from) - order.indexOf(to)),
  }))
}

/** その行に出る登場者。mermaid は、宣言・覚え書き・矢印のどれかに初めて出た順に列を並べる。 */
function participantsIn(line: string): readonly string[] {
  const declared = SEQUENCE_PARTICIPANT.exec(line)?.[1]
  if (declared !== undefined) {
    return [declared]
  }
  const noted = SEQUENCE_NOTE.exec(line)?.[1]
  if (noted !== undefined) {
    return noted.split(",").map((id) => id.trim())
  }
  const message = SEQUENCE_MESSAGE.exec(line)
  return message === null ? [] : [message[1] ?? "", message[2] ?? ""]
}

function messageHeight({ text, distance }: SequenceMessage): number {
  const { width, actorMargin, wrapPadding } = SEQUENCE_SPACING
  const span = (width + actorMargin) * distance
  // mermaid は、隣どうしの矢印の字だけを線の内側に収め、ほかは線より余白の分だけ広く取る
  const room = distance === 1 ? span - 2 * wrapPadding : Math.max(span + 2 * wrapPadding, width)
  const lineCount = sumBy(text.split(LINE_BREAK), (part) =>
    Math.max(1, wrapped(part, SEQUENCE_FONT_PX, room).length),
  )
  return SEQUENCE_MESSAGE_PX + SEQUENCE_WRAPPED_LINE_PX * (lineCount - 1)
}

/** エッジの並びから、いちばん長い道のノード数を数える（輪があれば辿りきった所で止める）。 */
function flowRanks(lines: readonly string[]): number {
  const next = new Map<string, Set<string>>()
  for (const line of lines) {
    if (FLOW_SKIPPED.test(line)) {
      continue
    }
    const ids = line
      .split(FLOW_ARROW)
      .map((part) => NODE_ID.exec(part)?.[1])
      .filter((id): id is string => id !== undefined)
    if (ids.length < 2) {
      continue
    }
    for (const [index, from] of ids.entries()) {
      const to = ids[index + 1]
      if (to !== undefined) {
        next.set(from, (next.get(from) ?? new Set()).add(to))
      }
    }
  }
  const memo = new Map<string, number>()
  const longest = (id: string, visiting: ReadonlySet<string>): number => {
    const cached = memo.get(id)
    if (cached !== undefined) {
      return cached
    }
    const following = [...(next.get(id) ?? [])].filter((to) => !visiting.has(to))
    const length =
      1 + Math.max(0, ...following.map((to) => longest(to, new Set([...visiting, id]))))
    memo.set(id, length)
    return length
  }
  return Math.max(0, ...[...next.keys()].map((id) => longest(id, new Set())))
}
