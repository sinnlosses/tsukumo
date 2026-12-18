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
// 背景のシェルの差し戻しの文面には ID と `description` を載せるが、記録に残すのは種類の名前だけ。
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
import type { ReportCheck } from "../../../../shared/report/report-check.ts"
import type { ToolErrorField } from "../../../../shared/report/tool-error-field.ts"
import type {
  ReportCalledEvent,
  SessionEvent,
  SessionEventOfKind,
} from "../../../../shared/session/session-event.ts"
import { bashCommandOf } from "../../../../shared/session/turn-step.ts"
import type { WorkPlanClosing, WorkPlanStanding } from "../../../../shared/session/work-plan.ts"
import { INITIAL_ASIDE_TURN, nextAsideTurn } from "../aside/aside-turn.ts"
import type { ReportDraft } from "../rules/draft.ts"
import {
  REPORT_FINISHED_WITH_NG_REJECTION_TEXT,
  REPORT_NOTHING_NEW_REJECTION_TEXT,
  REPORT_RESEND_REJECTION_TEXT,
  REPORT_UNRUN_CHECK_COMMAND_REJECTION_TEXT,
  REPORT_UNANSWERED_WORK_PLAN_REJECTION_TEXT,
  reportBackgroundRunningRejectionText,
  reportLaneRunningRejectionText,
} from "../rules/procedure-rejection.ts"
import type { ReportRejectionModes, ReportRejectionReason } from "../rules/rejection-mode.ts"
import {
  a2uiValidationFailedText,
  reportRejectionText,
  reportViolations,
} from "../rules/report-violation.ts"
import { a2uiStructureFaultField } from "../rules/structure.ts"
import { closingSpeech, countedRecord, withoutDroppedParts } from "./report-drawn-event.ts"
import { repairedReport } from "./report-repair.ts"
import type { ReportNews, ReportReview, ReportVerdict } from "./report-review-type.ts"
import { isSameReport } from "./same-report.ts"
import { toolErrorFieldsOf } from "./tool-error-field.ts"
import type { TurnRejection } from "./turn-rejection.ts"
import { type ClosingFit, isFinished, judgeWorkPlanClosing } from "./work-plan-closing-fit.ts"

/**
 * 判定が差し戻していないのに `isError` で返った呼び出し（形の検査で落ちて handler に届かなかったものと、handler で組んだ値が形の検査に落ちたもの）の理由の名前。
 * 差し戻しの記録（`report-rejected`）は handler ではなく `pass` が、この呼び出しの引数の字数つきで作る。
 */
const REPORT_TOOL_ERROR_REASON = "tool-error"

/** `a2ui` の版の部品の一覧が構造の規約に外れて差し戻した呼び出しの、記録の理由の名前。 */
export const A2UI_STRUCTURE_REJECTION_REASONS = [
  REPORT_TOOL_ERROR_REASON,
  "a2ui-structure",
] as const

/** 辿れない部品だけが違反の呼び出しを、部品を捨てて通したときに、通した呼び出しの記録（`report-counted`）へ残す名前。 */
const UNREFERENCED_DROPPED_REASON = "a2ui-unreferenced-dropped"

/**
 * handler の判定のうち、同じ呼び出しの `tool-finished` で記録に使う分。
 * `none` は判定の無い呼び出し（形の検査で落ちて handler に届かなかった・引数が読めなかった）。
 * `plainWordSpellings` は記録に残す理由に `plain-word` が入るときだけ埋まる。
 */
type HandlerJudgement =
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
  let rejectedInTurn: ReadonlySet<TurnRejection> = new Set()
  let held: readonly ReportCalledEvent[] = []
  // 引数が読めず（`conclusion` の形が不正）レポートにならなかった呼び出し。結果が届いたら差し戻しの記録にだけ使う。
  let malformed: readonly SessionEventOfKind<"report-malformed">[] = []
  // handler の直前の判定。同じ呼び出しの `tool-finished` で使い切る。
  let handlerJudgement: HandlerJudgement = NO_JUDGEMENT
  // handler が直前に捨てて通した、辿れない部品の ID。同じ呼び出しの `tool-finished` で使い切る。
  let handlerDroppedIds: readonly string[] = []
  // handler が直前に補って通した欠けた欄の理由名。同じ呼び出しの `tool-finished` で使い切る。
  let handlerFilledReasons: readonly ReportRejectionReason[] = []
  // handler が直前に補正して通した構造の違反の理由名と補正。同じ呼び出しの `tool-finished` で使い切る。
  let handlerRepair:
    | {
        readonly reasons: readonly string[]
        readonly repair: Parameters<ReportReview["noteRepairedStructure"]>[1]
      }
    | undefined
  // このターンで出した（描いた）`report`。送り直しの判定にだけ使う。
  let drawn: readonly ReportCalledEvent[] = []
  // 補足メッセージ（`aside`）で始まったターンか（走っているターンに届いた `aside` は保留。決まりは `nextAsideTurn`）。
  let asideTurn = INITIAL_ASIDE_TURN
  // このターンにメインが打った Bash のコマンド（`checks` の `command` との突き合わせにだけ使う）。
  let bashCommandsInTurn: readonly string[] = []

  const takeJudgement = (): HandlerJudgement => {
    const taken = handlerJudgement
    handlerJudgement = NO_JUDGEMENT
    return taken
  }

  const startTurn = (): void => {
    rejectedInTurn = new Set()
    drawn = []
    bashCommandsInTurn = []
  }

  const markRejected = (rejection: TurnRejection): void => {
    rejectedInTurn = new Set([...rejectedInTurn, rejection])
  }

  /** 判定と、通したときに記録へ残す段 `count` の条と、記録に残す理由に `plain-word` が入るときの表の綴り。 */
  const decide = (
    report: ReportDraft,
  ): {
    readonly verdict: ReportVerdict
    readonly counted: readonly ReportRejectionReason[]
    readonly plainWordSpellings: readonly string[]
    readonly derivedClosing: WorkPlanClosing
  } => {
    let derivedClosing: WorkPlanClosing = "none"
    let counted: readonly ReportRejectionReason[] = []
    let foundPlainWordSpellings: readonly string[] = []
    const accepted: ReportVerdict = { kind: "accepted" }
    // 当てはまった条を段で振り分ける。差し戻すなら枠を使って差し戻し、数えるだけなら預けて通す。
    const settle = (
      rejection: TurnRejection,
      reason: ReportRejectionReason,
      text: string,
    ): ReportVerdict => {
      if (modes[reason] === "count") {
        counted = [...counted, reason]
        return accepted
      }
      if (rejectedInTurn.has(rejection)) {
        return accepted
      }
      markRejected(rejection)
      return { kind: "rejected", text, reasons: [reason] }
    }
    const firstRejection = (): ReportVerdict => {
      const resend = drawn.some((previous) => isSameReport(previous, report))
        ? settle("resend", "resend", REPORT_RESEND_REJECTION_TEXT)
        : accepted
      if (resend.kind === "rejected") {
        return resend
      }
      const nothingNew = news.hasNews()
        ? accepted
        : settle("nothing-new", "nothing-new", REPORT_NOTHING_NEW_REJECTION_TEXT)
      if (nothingNew.kind === "rejected") {
        return nothingNew
      }
      const standing = workPlanStanding()
      const unanswered =
        standing.kind === "rejected"
          ? settle(
              "unanswered-work-plan",
              "unanswered-work-plan",
              REPORT_UNANSWERED_WORK_PLAN_REJECTION_TEXT,
            )
          : accepted
      if (unanswered.kind === "rejected") {
        return unanswered
      }
      const runningLanes =
        standing.kind === "planned" && !asideTurn.aside
          ? (standing.lanes ?? []).filter((lane) => lane.status === "running")
          : []
      const laneRunning =
        runningLanes.length > 0
          ? settle(
              "lane-running",
              "lane-running",
              reportLaneRunningRejectionText(runningLanes.map((lane) => lane.taskId)),
            )
          : accepted
      if (laneRunning.kind === "rejected") {
        return laneRunning
      }
      const closing: ClosingFit =
        standing.kind === "planned" && !asideTurn.aside
          ? judgeWorkPlanClosing(report, standing.remaining, standing.lanes)
          : { kind: "fit", derived: "none" }
      if (closing.kind === "closed-over-remaining") {
        counted = [...counted, closing.reason]
      }
      if (closing.kind !== "unfit" && closing.derived !== "none") {
        derivedClosing = closing.derived
        counted = [...counted, "missing-work-plan-closing"]
      }
      const closingVerdict =
        closing.kind === "unfit" ? settle("closing", closing.reason, closing.text) : accepted
      if (closingVerdict.kind === "rejected") {
        return closingVerdict
      }
      const finishedWithNg =
        isFinished(report.task) && hasNgCheck(report)
          ? settle("finished-with-ng", "finished-with-ng", REPORT_FINISHED_WITH_NG_REJECTION_TEXT)
          : accepted
      if (finishedWithNg.kind === "rejected") {
        return finishedWithNg
      }
      const shells = news.backgroundTasks().filter((task) => task.kind === "shell")
      const backgroundRunning =
        shells.length > 0 && !asideTurn.aside
          ? settle(
              "background-running",
              "background-running",
              reportBackgroundRunningRejectionText(shells),
            )
          : accepted
      if (backgroundRunning.kind === "rejected") {
        return backgroundRunning
      }
      const unrunCheck = report.checks.some((check) => isUnrunOkCheck(check, bashCommandsInTurn))
        ? settle(
            "unrun-check-command",
            "unrun-check-command",
            REPORT_UNRUN_CHECK_COMMAND_REJECTION_TEXT,
          )
        : accepted
      if (unrunCheck.kind === "rejected") {
        return unrunCheck
      }
      const violations = reportViolations(report)
      foundPlainWordSpellings = violations.flatMap((violation) =>
        violation.kind === "plain-word" ? violation.spellings : [],
      )
      const rejecting = violations.filter((violation) => modes[violation.kind] === "reject")
      counted = [
        ...counted,
        ...new Set(
          violations
            .filter((violation) => modes[violation.kind] === "count")
            .map((violation) => violation.kind),
        ),
      ]
      if (rejecting.length === 0 || rejectedInTurn.has("violation")) {
        return accepted
      }
      markRejected("violation")
      return {
        kind: "rejected",
        text: reportRejectionText(rejecting),
        reasons: unique(rejecting.map((violation) => violation.kind)),
      }
    }
    const verdict = firstRejection()
    const recordedReasons: readonly string[] =
      verdict.kind === "rejected" ? verdict.reasons : counted
    return {
      verdict,
      counted,
      plainWordSpellings: recordedReasons.includes("plain-word") ? foundPlainWordSpellings : [],
      derivedClosing: verdict.kind === "rejected" ? "none" : derivedClosing,
    }
  }

  const derivedClosingWithoutJudge = (
    report: Pick<ReportDraft, "task" | "workPlanClosing">,
  ): WorkPlanClosing => {
    const standing = workPlanStanding()
    if (standing.kind !== "planned" || asideTurn.aside) {
      return "none"
    }
    const closing = judgeWorkPlanClosing(report, standing.remaining, standing.lanes)
    return closing.kind === "unfit" ? "none" : closing.derived
  }

  const review: ReportReview = {
    judge: (report) => {
      const { verdict, counted, plainWordSpellings, derivedClosing } = decide(report)
      handlerJudgement =
        verdict.kind === "rejected"
          ? { kind: "rejected", reasons: verdict.reasons, toolErrorFields: [], plainWordSpellings }
          : { kind: "accepted", counted, plainWordSpellings, derivedClosing }
      return verdict
    },
    judgeStructure: (faults) => {
      if (rejectedInTurn.has("a2ui-structure")) {
        return { kind: "accepted" }
      }
      markRejected("a2ui-structure")
      handlerJudgement = {
        kind: "rejected",
        reasons: A2UI_STRUCTURE_REJECTION_REASONS,
        toolErrorFields: faults.map(a2uiStructureFaultField),
        plainWordSpellings: [],
      }
      return { kind: "rejected", text: a2uiValidationFailedText(faults) }
    },
    noteDroppedParts: (ids) => {
      handlerDroppedIds = ids
    },
    noteFilledFields: (fields) => {
      handlerFilledReasons = fields.map((field) =>
        field === "sessionRemaining" ? "missing-session-remaining" : "missing-waiting-line",
      )
    },
    noteRepairedStructure: (reasons, repair) => {
      handlerRepair = { reasons, repair }
    },
    nothingNewRejected: () => rejectedInTurn.has("nothing-new"),
    pass: (event) => {
      switch (event.kind) {
        case "report":
          held = [...held, event]
          return []
        case "report-malformed":
          malformed = [...malformed, event]
          return []
        case "tool-finished": {
          const failed = malformed.find((candidate) => candidate.toolUseId === event.toolUseId)
          if (failed !== undefined) {
            malformed = malformed.filter((candidate) => candidate !== failed)
            return [event, rejectionOf(takeJudgement(), failed.argumentChars, [], event.content)]
          }
          const report = held.find((candidate) => candidate.toolUseId === event.toolUseId)
          if (report === undefined) {
            return [event]
          }
          held = held.filter((candidate) => candidate !== report)
          const judgement = takeJudgement()
          const dropped = handlerDroppedIds
          handlerDroppedIds = []
          const filled = handlerFilledReasons
          handlerFilledReasons = []
          const repairedStructure = handlerRepair
          handlerRepair = undefined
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
                  derivedClosing: derivedClosingWithoutJudge(report),
                }
          const counted: readonly string[] = [
            ...accepted.counted,
            ...filled,
            ...(repairedStructure?.reasons ?? []),
            ...(dropped.length === 0 ? [] : [UNREFERENCED_DROPPED_REASON]),
          ]
          const structured =
            repairedStructure === undefined
              ? report
              : { ...report, components: repairedStructure.repair(report.components) }
          const repaired = repairedReport(
            withoutDroppedParts(structured, dropped),
            accepted.counted,
          )
          const kept =
            accepted.derivedClosing === "none"
              ? repaired
              : { ...repaired, workPlanClosing: accepted.derivedClosing }
          drawn = [...drawn, kept]
          news.markDrawn()
          return [
            kept,
            event,
            ...closingSpeech(kept),
            ...countedRecord(kept, counted, accepted.plainWordSpellings),
          ]
        }
        case "tool-started":
          if (event.name === "Bash") {
            bashCommandsInTurn = [...bashCommandsInTurn, bashCommandOf(event.input)]
          }
          return [event]
        case "request":
        case "turn-started":
        case "aside":
        case "turn-resumed":
        case "speech":
          asideTurn = nextAsideTurn(asideTurn, event)
          return [event]
        case "session-info":
          startTurn()
          return [event]
        case "turn-finished": {
          const unsettled = held.flatMap((report) => [report, ...closingSpeech(report)])
          held = []
          malformed = []
          asideTurn = nextAsideTurn(asideTurn, event)
          startTurn()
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

function isUnrunOkCheck(check: ReportCheck, bashCommands: readonly string[]): boolean {
  return (
    check.status === "ok" && check.command.trim() !== "" && !bashCommands.includes(check.command)
  )
}

function hasNgCheck(report: ReportDraft): boolean {
  return report.checks.some((check) => check.status === "ng")
}
