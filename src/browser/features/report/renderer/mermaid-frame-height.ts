// mermaid の図を描き終わるまで枠に持たせる高さ（px）を、ソースから見積もる。
// flowchart は段の並び（縦なら段数、横なら同じ段のノード数）、sequenceDiagram はメッセージの数と折り返した行数から寄せ、ほかは行数の目安に落とす。
// 係数は実測。縦の flowchart は mermaid 11.15.0 の既定の配置（1段 98px）、横の flowchart と sequenceDiagram は mermaid 13.0.0（sequenceDiagram は `SEQUENCE_SPACING` を渡した配置で、1行のメッセージ 50px、折り返し1行 20px）。

import { countBy, sumBy, unique } from "remeda"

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
/** 横の flowchart の、同じ段のノード1個あたりの高さと固定分。`<pre>` に差したあとの高さで測った。 */
const COLUMN_PX = 100
const COLUMN_BASE_PX = -34
/** ひし形は高いが、図が枠の幅に縮むので、1個あたりの高さは低くなる。 */
const DECISION_COLUMN_PX = 60
const DECISION_BASE_PX = 28
const DECISION_MIN_PX = 148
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
/** `{{` は六角形なので除く。 */
const DECISION_NODE = /^\s*[\w-]+\{(?!\{)/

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
  if (flow !== null) {
    const { ranks, decides } = flowShape(lines.slice(1))
    if (ranks.length > 0) {
      return ["LR", "RL"].includes(flow[1] ?? "")
        ? horizontalFlowHeight(Math.max(...Object.values(countBy(ranks, String))), decides)
        : RANK_PX * Math.max(...ranks) + RANK_BASE_PX + FRAME_EXTRA_PX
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

/** 横の flowchart の高さ。`columns` は同じ段に並ぶノードの最大数。 */
function horizontalFlowHeight(columns: number, decides: boolean): number {
  return decides
    ? Math.max(DECISION_MIN_PX, DECISION_COLUMN_PX * columns + DECISION_BASE_PX)
    : COLUMN_PX * columns + COLUMN_BASE_PX
}

/** `ranks` はエッジの端のノードごとの段（1起点）。 */
type FlowShape = { readonly ranks: readonly number[]; readonly decides: boolean }

function flowShape(lines: readonly string[]): FlowShape {
  const next = new Map<string, Set<string>>()
  let decides = false
  for (const line of lines) {
    if (FLOW_SKIPPED.test(line)) {
      continue
    }
    const parts = line.split(FLOW_ARROW)
    decides ||= parts.some((part) => DECISION_NODE.test(part))
    const ids = parts
      .map((part) => NODE_ID.exec(part)?.[1])
      .filter((id): id is string => id !== undefined)
    for (const [index, from] of ids.entries()) {
      const to = ids[index + 1]
      if (to !== undefined) {
        next.set(from, (next.get(from) ?? new Set()).add(to))
      }
    }
  }
  return { ranks: nodeRanks(next), decides }
}

/** 段は始点からのいちばん長い道で決める。輪の戻り道のエッジは数えない。 */
function nodeRanks(next: ReadonlyMap<string, ReadonlySet<string>>): readonly number[] {
  const visited = new Set<string>()
  const open = new Set<string>()
  const finished: string[] = []
  const forward = new Map<string, readonly string[]>()
  const visit = (id: string): void => {
    visited.add(id)
    open.add(id)
    const following = [...(next.get(id) ?? [])].filter((to) => !open.has(to))
    forward.set(id, following)
    for (const to of following) {
      if (!visited.has(to)) {
        visit(to)
      }
    }
    open.delete(id)
    finished.push(id)
  }
  for (const id of next.keys()) {
    if (!visited.has(id)) {
      visit(id)
    }
  }
  const ranks = new Map<string, number>()
  for (const id of finished.toReversed()) {
    const rank = ranks.get(id) ?? 1
    ranks.set(id, rank)
    for (const to of forward.get(id) ?? []) {
      ranks.set(to, Math.max(ranks.get(to) ?? 1, rank + 1))
    }
  }
  return [...ranks.values()]
}
