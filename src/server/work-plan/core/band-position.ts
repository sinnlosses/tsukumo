// 進み具合のプログレスバーの現在位置を、モデルに返す1文にする。
// 帯・札・一覧と同じ `currentPhaseOf` の結果を言い、帯のフェーズの数え方を別に持たない。

import { phaseLabel } from "../../../shared/session/work-plan-phase-number.ts"
import {
  currentPhaseOf,
  type DelegatedRange,
  type LatestWorkPlan,
} from "../../../shared/session/work-plan.ts"

const HANDBACK_NOTE_HEAD = "tsukumo の注記（委譲先の返却の本文ではない）:"

/** ワークプランが無ければ空文字列。 */
export function bandPositionText(plan: LatestWorkPlan): string {
  if (plan.kind === "none") {
    return ""
  }
  const phase = currentPhaseOf(plan)
  const position =
    phase.kind === "phase"
      ? `プログレスバーの今のフェーズは ${phaseLabel(phase)}。`
      : "プログレスバーのフェーズは全部済んでいる。"
  if (plan.delegatedRange.kind === "none") {
    return position
  }
  if (plan.delegatedRange.kind === "pending") {
    return `${position}範囲の要素だけが番号を持たない（委譲先のフェーズの数が決まるまで）。範囲の前と後ろは群ごとに1から数える。`
  }
  return `${position}プログレスバーは範囲の前（前）・範囲（本）・範囲の後ろ（後）の群ごとに1から数え、本の番号は委譲先のフェーズの番号と同じ。セリフで番号を言うのは本だけで、前・後は名前で言う。`
}

// 言い換える前の transcript の行も読む。
const RANGE_LINE_PATTERN = /^委譲先の(?:フェーズ|段)の範囲: first=(\d+) count=(\d+)$/mu

/**
 * 受け付けた `work_plan` の答えに添える、tsukumo が確定した委譲先のフェーズの範囲の1行。
 * transcript から組み直すとき、`phase_result` の `count` の代わりにここから範囲を読む（{@link delegatedRangeFromAnswer}）。
 */
export function delegatedRangeLine(range: DelegatedRange): string {
  return range.kind === "range"
    ? `委譲先のフェーズの範囲: first=${range.first} count=${range.count}`
    : ""
}

/** {@link delegatedRangeLine} の行を答えから読む。無ければ undefined。 */
export function delegatedRangeFromAnswer(answer: string): DelegatedRange | undefined {
  const match = RANGE_LINE_PATTERN.exec(answer)
  const [, first, count] = match ?? []
  return first === undefined || count === undefined
    ? undefined
    : { kind: "range", first: Number(first), count: Number(count) }
}

/**
 * 返却を運ぶメインの入力に添える注記。
 * `lines` は返却ごとの1文（{@link RESULT_CALLED_HANDBACK_LINE}・{@link PHASE_RESULT_MISSING_HANDBACK_LINE}）、`current` は返却を受けたあとのワークプラン。
 * 行が無ければ空文字列。ワークプランが無ければ帯の位置の文は付かない。
 */
export function handbackNoteText(lines: readonly string[], current: LatestWorkPlan): string {
  if (lines.length === 0) {
    return ""
  }
  return `${HANDBACK_NOTE_HEAD}${lines.join("")}${bandPositionText(current)}`
}

/** 前の依頼から持ち越したレーンの完了の知らせに添える1文。委譲ゲートは立てず、マージの手順と `work_plan` の渡し方だけを言う。 */
export function carriedLaneFinishedHandbackLine(taskId: string): string {
  return `前の依頼のレーン ${taskId} が完了した。マージは今までの手順で行い、\`work_plan\` は今の依頼の並びのまま呼ぶ。`
}

/** `phase_result` を呼んだ委譲先の返却に添える1文。帯はその `phase_result` で動いている。 */
export const RESULT_CALLED_HANDBACK_LINE =
  "委譲先は `phase_result` で結果を返した。進んだ位置のまま `work_plan` を呼ぶ（返却に summary が無ければ、`phaseSummary` に返却を読んだそのフェーズのまとめを記述する）。"

/** ワークフロースクリプト（`Workflow`）の完了の知らせに添える1文。スクリプトの中の委譲先が呼んだ `phase_result` で、帯はスクリプトの走るあいだに進んでいる。 */
export const WORKFLOW_FINISHED_HANDBACK_LINE =
  "ワークフロースクリプトが完了した。ワークフロースクリプトの中の委譲先が `phase_result` で返した結果で、プログレスバーは進んでいる。"

/** レーン（isolated で走らせたワークフロースクリプト）の完了の知らせに添える1文。どのレーンの返却かをタスクの ID で言う。 */
export function laneFinishedHandbackLine(taskId: string): string {
  return `レーン ${taskId} のワークフロースクリプトが完了した。ワークフロースクリプトの中の委譲先が \`phase_result\` で返した結果で、そのレーンのプログレスバーは進んでいる。`
}

/** 委譲ゲートの拒否文に添える、ゲートを立てたレーンのタスクの ID。レーンが無ければ空文字列。 */
export function gateLanesText(taskIds: readonly string[]): string {
  return taskIds.length === 0 ? "" : `（レーン ${taskIds.join("・")} の返却で立った印）`
}

/** `phase_result` を呼ばなかった委譲先の返却に添える1文。計画だけの回は呼ばない決まりなので、帯は動いていない。 */
export const PHASE_RESULT_MISSING_HANDBACK_LINE =
  "委譲先は `phase_result` を呼ばなかったので、返却ではプログレスバーは動いていない（計画だけの回なら正しい）。" +
  "その返却でフェーズが完了したなら、位置を進めた `work_plan` に `phaseSummary` を記述して呼ぶ。" +
  "計画だけの回なら、計画で決定した範囲のフェーズの数を `delegatedRange` の `count` に記述して並びを再構成する（`current` は範囲の前のままでよい）。"
