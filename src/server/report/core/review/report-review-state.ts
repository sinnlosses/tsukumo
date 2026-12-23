// `report` の差し戻し（`createReportReview`）が持つ状態の型と、その遷移。
// 欄はターンの覚え・呼び出しの預かり・handler から次の `tool-finished` へ渡す札の3種類。
// 遷移は引数を書き換えずに新しい状態を返し、札や預かりを取り出す関数は取り出した値との組を返す。

import type { ToolErrorField } from "../../../../shared/report/tool-error-field.ts"
import {
  type AsideTurnState,
  INITIAL_ASIDE_TURN,
  nextAsideTurn,
} from "../../../../shared/session/aside-turn.ts"
import type {
  ReportCalledEvent,
  SessionEvent,
  SessionEventOfKind,
} from "../../../../shared/session/session-event.ts"
import type { WorkPlanClosing } from "../../../../shared/session/work-plan.ts"
import type { ReportRejectionReason } from "../rules/rejection-mode.ts"
import type { ReportReview } from "./report-review-type.ts"
import type { TurnRejection } from "./turn-rejection.ts"

/**
 * handler の判定のうち、同じ呼び出しの `tool-finished` で記録に使う分。
 * `none` は判定の無い呼び出し（形の検査で落ちて handler に届かなかった・引数が読めなかった）。
 * `plainWordSpellings` は記録に残す理由に `plain-word` が入るときだけ埋まる。
 */
export type HandlerJudgement =
  | { readonly kind: "none" }
  | {
      readonly kind: "rejected"
      readonly reasons: readonly string[]
      readonly toolErrorFields: readonly ToolErrorField[]
      readonly plainWordSpellings: readonly string[]
    }
  | {
      readonly kind: "accepted"
      readonly counted: readonly ReportRejectionReason[]
      readonly plainWordSpellings: readonly string[]
      readonly derivedClosing: WorkPlanClosing
    }

const NO_JUDGEMENT: HandlerJudgement = { kind: "none" }

/** handler が直前に補正して通した構造の違反の理由名と補正。`none` は補正の無い呼び出し。 */
export type HandlerRepair =
  | { readonly kind: "none" }
  | {
      readonly kind: "repaired"
      readonly reasons: readonly string[]
      readonly repair: Parameters<ReportReview["noteRepairedStructure"]>[1]
    }

const NO_REPAIR: HandlerRepair = { kind: "none" }

export type ReportReviewState = {
  /** このターンで使った差し戻しの枠。 */
  readonly rejectedInTurn: ReadonlySet<TurnRejection>
  /** このターンで出した（描いた）`report`。送り直しの判定にだけ使う。 */
  readonly drawn: readonly ReportCalledEvent[]
  /** 補足メッセージ（`aside`）で始まったターンか（走っているターンに届いた `aside` は保留。決まりは `nextAsideTurn`）。 */
  readonly asideTurn: AsideTurnState
  /** 結果を待って預かっている `report`。 */
  readonly held: readonly ReportCalledEvent[]
  /** 引数が読めず（`conclusion` の形が不正）レポートにならなかった呼び出し。結果が届いたら差し戻しの記録にだけ使う。 */
  readonly malformed: readonly SessionEventOfKind<"report-malformed">[]
  /** handler の直前の判定。 */
  readonly judgement: HandlerJudgement
  /** 1ターン1回の上限に当たって差し戻さずに通した理由の名前。 */
  readonly capPassed: readonly string[]
  /** handler が直前に捨てて通した、辿れない部品の ID。 */
  readonly droppedIds: readonly string[]
  /** handler が直前に補って通した欠けた欄の理由名。 */
  readonly filledReasons: readonly ReportRejectionReason[]
  /** handler が直前に補正して通した構造の違反。 */
  readonly repair: HandlerRepair
}

export const INITIAL_REPORT_REVIEW_STATE: ReportReviewState = {
  rejectedInTurn: new Set(),
  drawn: [],
  asideTurn: INITIAL_ASIDE_TURN,
  held: [],
  malformed: [],
  judgement: NO_JUDGEMENT,
  capPassed: [],
  droppedIds: [],
  filledReasons: [],
  repair: NO_REPAIR,
}

/** ターンの頭。枠と描いた `report` を忘れる。 */
export function startTurn(state: ReportReviewState): ReportReviewState {
  return { ...state, rejectedInTurn: new Set(), drawn: [] }
}

export function markRejected(
  state: ReportReviewState,
  rejection: TurnRejection,
): ReportReviewState {
  return { ...state, rejectedInTurn: new Set([...state.rejectedInTurn, rejection]) }
}

export function notePassedByCap(
  state: ReportReviewState,
  reasons: readonly string[],
): ReportReviewState {
  return { ...state, capPassed: [...state.capPassed, ...reasons] }
}

export function takeCapPassed(
  state: ReportReviewState,
): readonly [readonly string[], ReportReviewState] {
  return [state.capPassed, { ...state, capPassed: [] }]
}

export function takeJudgement(
  state: ReportReviewState,
): readonly [HandlerJudgement, ReportReviewState] {
  return [state.judgement, { ...state, judgement: NO_JUDGEMENT }]
}

/** handler が補って通した分の札（捨てた部品・補った欄・直した構造）をまとめて取り出す。 */
export function takeAmendments(
  state: ReportReviewState,
): readonly [
  Pick<ReportReviewState, "droppedIds" | "filledReasons" | "repair">,
  ReportReviewState,
] {
  const { droppedIds, filledReasons, repair } = state
  return [
    { droppedIds, filledReasons, repair },
    { ...state, droppedIds: [], filledReasons: [], repair: NO_REPAIR },
  ]
}

export function holdReport(state: ReportReviewState, report: ReportCalledEvent): ReportReviewState {
  return { ...state, held: [...state.held, report] }
}

export function releaseReport(
  state: ReportReviewState,
  report: ReportCalledEvent,
): ReportReviewState {
  return { ...state, held: state.held.filter((candidate) => candidate !== report) }
}

export function holdMalformed(
  state: ReportReviewState,
  call: SessionEventOfKind<"report-malformed">,
): ReportReviewState {
  return { ...state, malformed: [...state.malformed, call] }
}

export function releaseMalformed(
  state: ReportReviewState,
  call: SessionEventOfKind<"report-malformed">,
): ReportReviewState {
  return { ...state, malformed: state.malformed.filter((candidate) => candidate !== call) }
}

export function noteDrawn(state: ReportReviewState, report: ReportCalledEvent): ReportReviewState {
  return { ...state, drawn: [...state.drawn, report] }
}

export function noteAsideTurn(state: ReportReviewState, event: SessionEvent): ReportReviewState {
  return { ...state, asideTurn: nextAsideTurn(state.asideTurn, event) }
}

/** ターンの終わり。預かりを空にしてターンの覚えを忘れる（札は残る）。 */
export function finishTurn(
  state: ReportReviewState,
  event: SessionEventOfKind<"turn-finished">,
): ReportReviewState {
  return startTurn(noteAsideTurn({ ...state, held: [], malformed: [] }, event))
}
