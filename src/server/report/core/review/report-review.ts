// `report` の差し戻し（「検査 → 整形 → 描画」の検査のフェーズ）。
// 規約違反のある `report` を画面に出さずに差し戻し、直した呼び直しを描く。
// 1ターンに差し戻すのは1回まで（2回目からは違反があっても通す。無限に往復させない）。
// 条ごとの段（`REPORT_REJECTION_MODES`）が `count` の条は差し戻さず、通した呼び出しの記録（`report-counted`）に名前を残すだけ。
//
// 同じターンで画面に出した `report` と同じ引数の呼び出しも差し戻す（送り直し）。
// `Stop` の関所（`ReportGate`）に止められたモデルが、止められた本文を入れずに前の `report` を送り直して関所を抜ける形を塞ぐ。
// 関所は2回目の止まりを止めないので、送り直しを通すと止めた本文が画面に出ないまま終わる（`docs/research/report-tool-trial.md`「残った穴の形」）。
// 比べるのは `conclusion` / `favor` の前後の空白を除いたものと、`figure` と `sections` と `checks` の中身。
// 覚えるのは `ReportReview.pass` が出した（描いた）`report` だけなので、サブエージェントの `report`（変換で捨てる）とは比べない。
//
// 「新しい事実」は文面ではなく、直前に描いた `report` のあとに届いたもので決める:
// 利用者の依頼（`request` / `turn-started`）と脇の話（`aside`）、メインが呼んだ `speak` / `report` 以外のツールの結果、バックグラウンドタスクの終わり（顔ぶれから消えた）。
// バックグラウンドタスクの終わりはターンの外で届くので、これだけはターンの区切りで戻さない。
// サブエージェントの `SendMessage` の合図は流れに見えないので数えない。
//
// 差し戻しの枠の一覧と見る順、補足メッセージのターン（`aside` から次の依頼・続きのターン・ターンの終わりまで）で見る枠は `ReportReview.judge` が正典。
// 枠は規約違反の枠とは別に数える（規約違反で差し戻して直した `report` を送り直す形もある）。
// ワークプランの立ち位置は `WorkPlanReview.standing` から受け取る。フェーズの閉じ方は同じ依頼にワークプランがあるときだけ見る。
// バックグラウンドのシェルの差し戻しの文面には ID と `description` を載せるが、記録に残すのは種類の名前だけ。
// 判定そのものは `decideReport`、持ち越す状態とその遷移は `ReportReviewState` が持つ。
//
// 判定の窓口は `report` の handler だけ（`ReportReview.judge`）。
// `assistant` メッセージの変換は `report` イベントを作るだけで判定しない。
// `ReportReview.pass` がそのイベントを同じ呼び出しの `tool-finished` まで預かり、handler が返した `isError`（差し戻したら true）に従って描くか捨てるかを決める。
// handler と変換の両方で判定すると回数の数え方が食い違いうる。
// SDK は handler の呼び出し（制御リクエスト）と `assistant` メッセージの届く順を決めないので、結果（`tool_result`）が必ず handler より後に届くことだけを当てにしている。
//
// handler はサブエージェントの呼び出しとメインの呼び出しを見分けられないので、サブエージェントの `report` も差し戻しの判定に数える。
// MCP の handler に `parent_tool_use_id` は届かず、届くのはその呼び出し自身の `_meta["claudecode/toolUseId"]` と `requestId` だけ（`toolUseId` を `assistant` メッセージの `tool_use` と突き合わせるには、上の届く順の保証が要る）。
// 違反の差し戻し・送り直し・新しい事実の判定のどれでも、サブエージェントの呼び出しがそのターンの1回を使いうる。
// サブエージェントの `report` はどのみち描かないので、失うのはメインの差し戻しの機会だけ。

import { unique } from "remeda"

import type {
  ReportArgumentChars,
  ReportArgumentField,
} from "../../../../shared/report/report-argument-size.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import type { WorkPlanStanding } from "../../../../shared/session/work-plan.ts"
import type { ReportRejectionModes, ReportRejectionReason } from "../rules/rejection-mode.ts"
import { a2uiValidationFailedText } from "../rules/report-violation.ts"
import { a2uiStructureFaultField } from "../rules/structure.ts"
import { decideReport, derivedClosingWithoutJudge } from "./report-decision.ts"
import { closingSpeech, countedRecord, withoutDroppedParts } from "./report-drawn-event.ts"
import { repairedReport } from "./report-repair.ts"
import {
  finishTurn,
  type HandlerJudgement,
  holdMalformed,
  holdReport,
  INITIAL_REPORT_REVIEW_STATE,
  markRejected,
  noteAsideTurn,
  noteDrawn,
  notePassedByCap,
  releaseMalformed,
  releaseReport,
  startTurn,
  takeAmendments,
  takeCapPassed,
  takeJudgement,
} from "./report-review-state.ts"
import type { FillableReportField, ReportNews, ReportReview } from "./report-review-type.ts"
import { toolErrorFieldsOf } from "./tool-error-field.ts"

/**
 * 判定が差し戻していないのに `isError` で返った呼び出し（形の検査で落ちて handler に届かなかったものと、handler で組んだ値が形の検査に落ちたもの）の理由の名前。
 * 差し戻しの記録（`report-rejected`）は handler ではなく `pass` が、この呼び出しの引数の字数つきで作る。
 */
const REPORT_TOOL_ERROR_REASON = "tool-error"

/** `a2ui` の版の部品の一覧が構造の規約に外れて差し戻した呼び出しの、記録の理由の名前。 */
export const A2UI_STRUCTURE_REJECTION_REASONS = ["a2ui-structure"] as const

/** 辿れない部品だけが違反の呼び出しを、部品を捨てて通したときに、通した呼び出しの記録（`report-counted`）へ残す名前。 */
const UNREFERENCED_DROPPED_REASON = "a2ui-unreferenced-dropped"

/** 欠けても補って通した欄ごとの、記録の理由の名前。 */
const FILLED_FIELD_REASONS = {
  sessionRemaining: "missing-session-remaining",
  waitingLine: "missing-waiting-line",
  turnTitle: "missing-turn-title",
} as const satisfies Record<FillableReportField, ReportRejectionReason>

/**
 * {@link ReportReview} を1つ作る。セッション1つに1つ（ターンの区切りを `pass` で見ている）。
 * ターンの頭は `session-info`（SDK のターンの頭に毎回届く）と `turn-finished`。
 * `workPlanStanding` は判定のたびに呼び、いまのワークプランの立ち位置を読む。
 * `modes` は条ごとの段（本番は `REPORT_REJECTION_MODES`）。
 */
export function createReportReview(
  workPlanStanding: () => WorkPlanStanding,
  news: ReportNews,
  modes: ReportRejectionModes,
): ReportReview {
  let state = INITIAL_REPORT_REVIEW_STATE

  /** 上限で通した札を使い切り、`pass-by-cap` の記録にする。 */
  const takeCapPassedEvents = (): readonly SessionEvent[] => {
    const [reasons, next] = takeCapPassed(state)
    state = next
    return unique(reasons).map((reason): SessionEvent => ({
      kind: "gate-refused",
      source: "report",
      reason,
      role: "main",
      mode: "pass-by-cap",
    }))
  }

  const review: ReportReview = {
    judge: (report) => {
      const decision = decideReport({ workPlanStanding, news, modes }, state, report)
      const { verdict, counted, plainWordSpellings, derivedClosing } = decision
      const judgement: HandlerJudgement =
        verdict.kind === "rejected"
          ? { kind: "rejected", reasons: verdict.reasons, toolErrorFields: [], plainWordSpellings }
          : { kind: "accepted", counted, plainWordSpellings, derivedClosing }
      state = { ...decision.state, judgement }
      return verdict
    },
    judgeStructure: (faults) => {
      if (state.rejectedInTurn.has("a2ui-structure")) {
        state = notePassedByCap(state, A2UI_STRUCTURE_REJECTION_REASONS)
        return { kind: "accepted" }
      }
      state = {
        ...markRejected(state, "a2ui-structure"),
        judgement: {
          kind: "rejected",
          reasons: A2UI_STRUCTURE_REJECTION_REASONS,
          toolErrorFields: faults.map(a2uiStructureFaultField),
          plainWordSpellings: [],
        },
      }
      return { kind: "rejected", text: a2uiValidationFailedText(faults) }
    },
    noteDroppedParts: (ids) => {
      state = { ...state, droppedIds: ids }
    },
    noteFilledFields: (fields) => {
      state = {
        ...state,
        filledReasons: fields.map((field) => FILLED_FIELD_REASONS[field]),
      }
    },
    noteRepairedStructure: (reasons, repair) => {
      state = { ...state, repair: { kind: "repaired", reasons, repair } }
    },
    nothingNewRejected: () => state.rejectedInTurn.has("nothing-new"),
    pass: (event) => {
      switch (event.kind) {
        case "report":
          state = holdReport(state, event)
          return []
        case "report-malformed":
          state = holdMalformed(state, event)
          return []
        case "tool-finished": {
          const failed = state.malformed.find(
            (candidate) => candidate.toolUseId === event.toolUseId,
          )
          if (failed !== undefined) {
            state = releaseMalformed(state, failed)
            takeCapPassedEvents()
            const [judgement, next] = takeJudgement(state)
            state = next
            return [event, rejectionOf(judgement, failed.argumentChars, [], event.content)]
          }
          const report = state.held.find((candidate) => candidate.toolUseId === event.toolUseId)
          if (report === undefined) {
            return [event]
          }
          const [judgement, judged] = takeJudgement(releaseReport(state, report))
          const [{ droppedIds, filledReasons, repair }, amended] = takeAmendments(judged)
          state = amended
          const capPassed = takeCapPassedEvents()
          if (event.isError) {
            return [
              event,
              rejectionOf(judgement, report.argumentChars, report.inheritedFields, event.content),
            ]
          }
          // `judge` を通らない組み直しでも同じ閉じ方になるよう、判定が無いときは同じ入力から導く。
          const accepted =
            judgement.kind === "accepted"
              ? judgement
              : {
                  counted: [],
                  plainWordSpellings: [],
                  derivedClosing: derivedClosingWithoutJudge(workPlanStanding, state, report),
                }
          const counted: readonly string[] = [
            ...accepted.counted,
            ...filledReasons,
            ...(repair.kind === "none" ? [] : repair.reasons),
            ...(droppedIds.length === 0 ? [] : [UNREFERENCED_DROPPED_REASON]),
          ]
          const structured =
            repair.kind === "none"
              ? report
              : { ...report, components: repair.repair(report.components) }
          const repaired = repairedReport(
            withoutDroppedParts(structured, droppedIds),
            accepted.counted,
          )
          const kept =
            accepted.derivedClosing === "none"
              ? repaired
              : { ...repaired, workPlanClosing: accepted.derivedClosing }
          state = noteDrawn(state, kept)
          news.markDrawn()
          return [
            kept,
            event,
            ...capPassed,
            ...closingSpeech(kept),
            ...countedRecord(kept, counted, accepted.plainWordSpellings),
          ]
        }
        case "request":
        case "turn-started":
        case "aside":
        case "turn-resumed":
        case "speech":
          state = noteAsideTurn(state, event)
          return [event]
        case "session-info":
          state = startTurn(state)
          return [event]
        case "turn-finished": {
          const unsettled = state.held.flatMap((report) => [report, ...closingSpeech(report)])
          state = finishTurn(state, event)
          return [...unsettled, event]
        }
        default:
          return [event]
      }
    },
  }

  return review
}

/** `isError` で返った呼び出しの記録。判定の差し戻しなら理由の名前、それ以外（判定まで届かなかった・組んだ値が形の検査に落ちた）は `tool-error`。 */
function rejectionOf(
  judgement: HandlerJudgement,
  argumentChars: ReportArgumentChars,
  inheritedFields: readonly ReportArgumentField[],
  resultContent: string,
): SessionEvent {
  return judgement.kind === "rejected"
    ? {
        kind: "report-rejected",
        reasons: judgement.reasons,
        argumentChars,
        inheritedFields,
        toolErrorFields: judgement.toolErrorFields,
        plainWordSpellings: judgement.plainWordSpellings,
      }
    : {
        kind: "report-rejected",
        reasons: [REPORT_TOOL_ERROR_REASON],
        argumentChars,
        inheritedFields,
        toolErrorFields: toolErrorFieldsOf(resultContent),
        plainWordSpellings: [],
      }
}
