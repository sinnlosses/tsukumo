// 進み具合のプログレスバーの左側。状態の印の種類と、見出しと、作業中でない状態の一文を決める。

import type { StampedPendingAsk } from "../session-driver/pending-ask.ts"
import type { TurnResult } from "./conversation-moment.ts"
import type { WorkStripMark } from "./work-strip-mark.ts"

/**
 * 進み具合のプログレスバーの状態の印が言える状態。レポートの無いやり取りは帯がフェーズの進みから決めるか、出さないので入らない。
 * `background` はターンが終わってバックグラウンドタスクだけが残るときで、やり取りの列の印には無い。
 */
export type WorkStripResult = Exclude<TurnResult, "no-report"> | "background"

/** 済んだレーンの見出し。 */
export const MERGED_HEADING = "マージ済み"

/** 止めたレーンの見出し「<フェーズの名前>で止めた」。名前が無ければ「作業中で止めた」。 */
export function stoppedHeadingOf(phaseName: string): string {
  return `${phaseName === "" ? "作業中" : phaseName}で止めた`
}

export type WorkStripStatus = {
  readonly mark: WorkStripMark
  readonly heading: string
  /** 狭い頭で見出しが収まらないときに替える短い語。縮めない状態は `heading` と同じ。 */
  readonly shortHeading: string
  /** 見出しの右に添える一文。作業中・バックグラウンドで作業中は、いまの手順の一文が別に置くので空。 */
  readonly statement: string
  /** 一文の色。止めたレーンの止めた事情だけ `ng`。 */
  readonly statementTone: "quiet" | "ng"
}

/** ピルに出しているレーンの決着。`open` はレーンを出していない・決着していない。 */
export type LaneSettle =
  | { readonly kind: "open" }
  | { readonly kind: "stopped"; readonly reason: string }
  | { readonly kind: "merged" }

export type WorkStripStatusSource = {
  readonly result: WorkStripResult
  /** 今のフェーズの名前。ワークプランが無い・今のフェーズが無ければ空。 */
  readonly phaseName: string
  /** ワークプランが届いているか。 */
  readonly planned: boolean
  readonly pending: readonly StampedPendingAsk[]
  readonly laneSettle: LaneSettle
}

const WORKING_HEADING = "作業中"

const FIXED_STATUS = {
  "awaiting-answer": { mark: "dot", heading: "返事を待っています", shortHeading: "答え待ち" },
  stopped: { mark: "square", heading: "止めました", shortHeading: "停止" },
  failed: { mark: "cross", heading: "失敗しました", shortHeading: "失敗" },
  done: { mark: "check", heading: "できました", shortHeading: "完了" },
} as const satisfies Record<
  Exclude<WorkStripResult, "working" | "background">,
  {
    readonly mark: WorkStripMark
    readonly heading: string
    readonly shortHeading: string
  }
>

export function workStripStatusOf(source: WorkStripStatusSource): WorkStripStatus {
  const { result } = source
  if (result === "working" || result === "background") {
    const { laneSettle } = source
    if (laneSettle.kind === "merged") {
      return {
        mark: "dot",
        heading: MERGED_HEADING,
        shortHeading: MERGED_HEADING,
        statement: "",
        statementTone: "quiet",
      }
    }
    const phase = source.planned && source.phaseName !== "" ? source.phaseName : WORKING_HEADING
    if (laneSettle.kind === "stopped") {
      const heading = stoppedHeadingOf(phase)
      return {
        mark: "dot",
        heading,
        shortHeading: heading,
        statement: laneSettle.reason,
        statementTone: laneSettle.reason === "" ? "quiet" : "ng",
      }
    }
    return {
      mark: "dot",
      heading: phase,
      shortHeading: phase,
      statement: "",
      statementTone: "quiet",
    }
  }
  return { ...FIXED_STATUS[result], statement: statementOf(source), statementTone: "quiet" }
}

function statementOf(source: WorkStripStatusSource): string {
  switch (source.result) {
    case "awaiting-answer":
      return pendingCountText(source.pending)
    case "stopped":
      return source.phaseName === "" ? "" : `${source.phaseName}の途中`
    default:
      return ""
  }
}

/** 「質問 2件」「許可 1件」「質問 1件・許可 1件」。質問は1回の問いに含まれる質問の数で数える。 */
function pendingCountText(pending: readonly StampedPendingAsk[]): string {
  const questions = pending.reduce(
    (sum, ask) => sum + (ask.kind === "question" ? ask.questions.length : 0),
    0,
  )
  const permissions = pending.filter((ask) => ask.kind === "permission").length
  return [
    ...(questions > 0 ? [`質問 ${String(questions)}件`] : []),
    ...(permissions > 0 ? [`許可 ${String(permissions)}件`] : []),
  ].join("・")
}
