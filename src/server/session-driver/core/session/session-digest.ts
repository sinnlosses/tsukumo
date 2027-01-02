// セッション1件の中身（依頼の数・要約・残り・最後のセリフ）と、依頼と結論の並びを transcript のメッセージ列から組む。SDK を呼ばない純粋な部分。
//
// 復元（`toRestoredEvents`）が組む履歴を数えた結果と同じになるよう、メッセージ列を1回なめて畳む。
// 差し戻された `speak` のセリフと、差し戻された `report` の要約・締めのセリフは拾わない。
// 差し戻しのあとの出し直しで省いた欄は、復元と同じ `ReportInheritance` で埋めてから畳む。
// 要約は `sessionSummary` が一度も通っていないときだけ、直近5ターンの `conclusion` の1文目を箇条に並べて代わりにする
// （これは復元の履歴には無い、この畳みだけの組み立て）。
// 読んだものはどこにも書き出さない。

import type { Expression } from "../../../../shared/character-pack/expression.ts"
import { foldInlineMarks } from "../../../../shared/report/inline-mark.ts"
import { firstLine } from "../../../../shared/report/masthead-text.ts"
import {
  MAX_SESSION_SUMMARY_LENGTH,
  type SessionDigest,
  type SessionRemaining,
  UNAVAILABLE_SESSION_DIGEST,
} from "../../../../shared/session/session-digest.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import {
  MAX_SESSION_TURN_COUNT,
  MAX_SESSION_TURN_TEXT_LENGTH,
  type SessionTurnList,
  type SessionTurnSummary,
  UNAVAILABLE_SESSION_TURN_LIST,
} from "../../../../shared/session/session-turn-list.ts"
import { clipWithEllipsis } from "../../../../shared/utils/clip-text.ts"
import { createReportInheritance } from "../../../report/core/review/report-inheritance.ts"
import { EMPTY_INPUT_LEDGER } from "./input-ledger.ts"
import { restoredMessageEvents } from "./session-restore.ts"

/** transcript を1回読んで組む2つ。 */
export type SessionReading = {
  readonly digest: SessionDigest
  readonly turnList: SessionTurnList
}

/** transcript のメッセージ列を、セッション1件の中身とやり取りの並びにする。列でなければ読めなかったものとして扱う。 */
export function toSessionReading(
  messages: unknown,
  expressions: readonly Expression[],
): SessionReading {
  if (!Array.isArray(messages)) {
    return { digest: UNAVAILABLE_SESSION_DIGEST, turnList: UNAVAILABLE_SESSION_TURN_LIST }
  }

  const reportInheritance = createReportInheritance()
  const folded = messages.reduce<DigestFold>(
    (fold, message) =>
      restoredMessageEvents(message, expressions, EMPTY_INPUT_LEDGER)
        .map((event) => reportInheritance.pass(event))
        .reduce(foldEvent, fold),
    INITIAL_FOLD,
  )
  const { summary, remaining, lastLine, conclusions, turns } = folded.turnOpen
    ? adoptHeld(folded)
    : folded
  return {
    digest: {
      kind: "known",
      requestCount: folded.requestCount,
      summary: clipped(summary) ?? clipped(conclusionBullets(conclusions)),
      remaining: clipped(remaining.kind === "remaining" ? remaining.text : undefined),
      lastLine,
    },
    turnList: {
      kind: "known",
      turns: turns.slice(-MAX_SESSION_TURN_COUNT),
      omittedCount: Math.max(0, turns.length - MAX_SESSION_TURN_COUNT),
    },
  }
}

function clippedTurnText(text: string): string {
  // `clipWithEllipsis` は上限の外に … を足すので、1字ぶん手前で切る。
  return [...text].length <= MAX_SESSION_TURN_TEXT_LENGTH
    ? text
    : clipWithEllipsis(text, MAX_SESSION_TURN_TEXT_LENGTH - 1)
}

/** `sessionSummary` が一度も書かれていないときに、要約の代わりに並べる結論の数（新しいほう）。 */
const RECENT_CONCLUSION_COUNT = 5

function conclusionBullets(conclusions: readonly string[]): string | undefined {
  return conclusions.length === 0
    ? undefined
    : conclusions.map((conclusion) => `- ${conclusion}`).join("\n")
}

function clipped(text?: string): string | undefined {
  const trimmed = text?.trim()
  return trimmed === undefined || trimmed === ""
    ? undefined
    : clipWithEllipsis(trimmed, MAX_SESSION_SUMMARY_LENGTH)
}

type HeldCall = {
  readonly call: Extract<SessionEvent, { readonly kind: "report" | "speak-called" }>
  /** 呼んだ時点のやり取りの位置（`turns` の添字）。最初の依頼より前なら -1。 */
  readonly turnIndex: number
}

/** 畳んでいる途中の姿。`held` は結果（`tool-finished`）をまだ受け取っていない `report` と `speak` の呼び出し。 */
type DigestFold = {
  readonly requestCount: number
  readonly summary?: string
  /** 最後に取り込んだ `report` の残り。`report` がまだ無ければ `none`。 */
  readonly remaining: SessionRemaining
  readonly lastLine?: string
  /** 通った `report` の結論の1文目。古い順で、直近 {@link RECENT_CONCLUSION_COUNT} 件。 */
  readonly conclusions: readonly string[]
  /** 依頼ごとのやり取り。古い順で全件。 */
  readonly turns: readonly SessionTurnSummary[]
  readonly held: readonly HeldCall[]
  readonly turnOpen: boolean
}

const INITIAL_FOLD: DigestFold = {
  requestCount: 0,
  summary: undefined,
  remaining: { kind: "none" },
  lastLine: undefined,
  conclusions: [],
  turns: [],
  held: [],
  turnOpen: false,
}

function foldEvent(fold: DigestFold, event: SessionEvent): DigestFold {
  switch (event.kind) {
    case "request": {
      const closed = fold.turnOpen ? adoptHeld(fold) : fold
      return {
        ...closed,
        requestCount: closed.requestCount + 1,
        turns: [...closed.turns, { request: clippedTurnText(firstLine(event.text)) }],
        turnOpen: true,
      }
    }
    // 脇の話と続きのターンは依頼に数えず、ターンの区切りだけを畳む。
    case "aside":
    case "turn-resumed":
      return { ...(fold.turnOpen ? adoptHeld(fold) : fold), turnOpen: true }
    case "report":
    case "speak-called":
      return {
        ...fold,
        held: [...fold.held, { call: event, turnIndex: fold.turns.length - 1 }],
      }
    case "tool-finished": {
      const held = fold.held.find((candidate) => candidate.call.toolUseId === event.toolUseId)
      if (held === undefined) {
        return fold
      }
      const rest = { ...fold, held: fold.held.filter((candidate) => candidate !== held) }
      return event.isError ? rest : adoptCall(rest, held)
    }
    case "turn-finished":
      return adoptHeld(fold)
    case "speech":
      return { ...fold, lastLine: event.text }
    default:
      return fold
  }
}

/** 預かっていた呼び出しを、並びの順に取り込む。 */
function adoptHeld(fold: DigestFold): DigestFold {
  return fold.held.reduce(adoptCall, { ...fold, held: [] })
}

function adoptCall(fold: DigestFold, { call, turnIndex }: HeldCall): DigestFold {
  if (call.kind === "speak-called") {
    return { ...fold, lastLine: call.speech.text }
  }
  const conclusion = foldInlineMarks(call.conclusionFirstSentence.trim())
  return {
    ...fold,
    summary: call.sessionSummary ?? fold.summary,
    remaining: call.sessionRemaining,
    conclusions: [...fold.conclusions, ...(conclusion === "" ? [] : [conclusion])].slice(
      -RECENT_CONCLUSION_COUNT,
    ),
    turns: fold.turns.map((turn, index) =>
      index === turnIndex
        ? {
            ...turn,
            conclusion: conclusion === "" ? turn.conclusion : clippedTurnText(conclusion),
            turnTitle: call.turnTitle,
            reportToolUseId: call.toolUseId,
          }
        : turn,
    ),
    lastLine: call.closing.kind === "speech" ? call.closing.text : fold.lastLine,
  }
}
