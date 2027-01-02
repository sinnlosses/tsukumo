// 記録（`records`）に登録するイベントのうち、畳み方の大きいものを畳んで次のセッションの姿を返す純粋関数。

import { NO_REPORT_CHANGE_SUMMARY } from "../report/report-change-summary.ts"
import { NO_REPORT_VERIFICATION } from "../report/report-verification.ts"
import { answersAsideOf } from "./aside-turn.ts"
import type { SpeechEvent } from "./session-event-speech.ts"
import type { ReportCalledEvent, SessionEventOfKind, ToolStartedEvent } from "./session-event.ts"
import { workPlanRecords } from "./session-record-edit.ts"
import type { SessionState } from "./session-state.ts"
import { runsInBackground } from "./tool-record.ts"
import { settleReportDrafting, withOpenSdkTurn } from "./turn-progress-fold.ts"

/** このセッションをあとで起こす予約を作る Claude Code の組み込みツールの名前。`shared` は SDK を読めないので文字列で持つ。 */
const WAKEUP_SCHEDULING_TOOL_NAMES: ReadonlySet<string> = new Set(["CronCreate", "ScheduleWakeup"])

export function advanceBySpeech(state: SessionState, event: SpeechEvent, at: number): SessionState {
  const answersAside = answersAsideOf(state.asideTurn)
  return {
    ...state,
    // 記録は登録しっぱなし（`speeches` と違ってターンの境目で捨てない）。過去のターンの吹き出しと表情をここから引き直す。
    records: [
      ...state.records,
      {
        kind: "speech",
        text: event.text,
        expression: event.expression,
        time: { kind: "stamped", at },
        answersAside,
      },
    ],
    // 前のターンのセリフが残っているなら、ここで捨てて今のターンだけの並びにする。
    speeches: [
      ...(state.speechCalledInTurn || answersAside ? state.speeches : []),
      { text: event.text, expression: event.expression, time: { kind: "stamped", at } },
    ],
    speechExpression: event.expression,
    speechCalledInTurn: true,
  }
}

/**
 * `tool-started` と同じく、届いた位置に登録するだけ（吹き出しにも帯の「いまの作業」にも出さない）。
 * フェーズの閉じ方が `finished` なら、閉じたワークプランの記録をその直前に登録する。
 */
export function advanceByReport(
  state: SessionState,
  event: ReportCalledEvent,
  at: number,
): SessionState {
  return {
    ...withOpenSdkTurn(settleReportDrafting(state, event.toolUseId), (open) => ({
      ...open,
      bodies: { ...open.bodies, report: true },
    })),
    records: [
      ...state.records,
      ...workPlanRecords(state.records, event, at),
      {
        kind: "report",
        toolUseId: event.toolUseId,
        conclusion: event.conclusion,
        keyFigures: event.keyFigures,
        favor: event.favor,
        sessionRemaining: event.sessionRemaining,
        checks: event.checks,
        task: event.task,
        workPlanClosing: event.workPlanClosing,
        waitingLine: event.waitingLine,
        turnTitle: event.turnTitle,
        changeSummary: NO_REPORT_CHANGE_SUMMARY,
        verification: NO_REPORT_VERIFICATION,
        imageSizes: event.imageSizes,
        unshelvedImages: event.unshelvedImages,
        components: event.components,
        time: { kind: "stamped", at },
      },
    ],
  }
}

export function advanceByToolStarted(
  state: SessionState,
  event: ToolStartedEvent,
  at: number,
): SessionState {
  const schedulesWakeup =
    event.parentToolUseId === undefined && WAKEUP_SCHEDULING_TOOL_NAMES.has(event.name)
  return {
    ...state,
    scheduledWakeups: state.scheduledWakeups + (schedulesWakeup ? 1 : 0),
    records: [
      ...state.records,
      {
        kind: "tool",
        toolUseId: event.toolUseId,
        name: event.name,
        input: event.input,
        nested: event.parentToolUseId !== undefined,
        startedAt: { kind: "stamped", at },
        status: { kind: "running" },
        backgroundEnd: runsInBackground(event.name, event.input)
          ? { kind: "awaiting" }
          : { kind: "foreground" },
      },
    ],
  }
}

/**
 * 答えが確定した1回だけ登録する（未回答の質問は記録に残さない）。
 * 集計期間の切り詰めは要らない（質問はやり取りの境目にならないので、次の `request` が来たときに一緒に古いぶんが落ちる）。
 */
export function advanceByQuestionAnswered(
  state: SessionState,
  event: SessionEventOfKind<"question-answered">,
): SessionState {
  return {
    ...state,
    records: [
      ...state.records,
      {
        kind: "question",
        toolUseId: event.toolUseId,
        questions: event.questions,
        answers: event.answers,
        briefs: event.briefs,
        imageSizes: event.imageSizes,
        unshelvedImages: event.unshelvedImages,
      },
    ],
  }
}
