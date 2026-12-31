// イベント1件を畳み込んで次のセッションの姿を返す純粋関数。
// 時刻は畳み込みの中で時計を読まず、イベントに打たれた `at`（エポックミリ秒）を受け取る（サーバとブラウザの状態が同じになるように、時刻はイベントの発生側が決める）。
// 種類ごとの表のうち、設定は `SETTING_FOLDS`、レーンは `LANE_FOLDS`、診断は `DIAGNOSTIC_FOLDS` が持つ。
// ここにはターン・記録・セリフなどの芯を置き、全部を合わせて引く。

import { applyDiaryEvent, type DiaryEvent } from "../diary/diary.ts"
import { applyTaskSummaryChange } from "../repository/task-summary-change.ts"
import type { PendingAsk, StampedPendingAsk } from "../session-driver/pending-ask.ts"
import { applyUsageReviewEvent, type UsageReviewEvent } from "../usage/usage-review.ts"
import { isBlankText } from "../utils/blank-text.ts"
import { clipText, clipWithEllipsis } from "../utils/clip-text.ts"
import { nextAsideTurn } from "./aside-turn.ts"
import { carriedLanesOf, runningRunsOf } from "./lane-work-plan.ts"
import { DIAGNOSTIC_FOLDS } from "./session-advance-diagnostic.ts"
import { keepState, type SessionEventFolds } from "./session-advance-fold-table.ts"
import {
  advanceByQuestionAnswered,
  advanceByReport,
  advanceBySpeech,
  advanceByToolStarted,
} from "./session-advance-record.ts"
import { SETTING_FOLDS } from "./session-advance-setting.ts"
import { LANE_FOLDS } from "./session-advance-workflow.ts"
import { isSessionEventKind } from "./session-event-kind.ts"
import type { SessionEvent } from "./session-event.ts"
import {
  settleUtterance,
  trimToRecentTurns,
  withReportChangeSummary,
  withReportMap,
  withReportVerification,
  workPlanRecordOf,
} from "./session-record-edit.ts"
import { MAX_TOOL_TEXT_LENGTH } from "./session-record.ts"
import type { SessionState } from "./session-state.ts"
import { finishTool } from "./tool-record.ts"
import {
  addDraftComponent,
  beginAside,
  beginTurn,
  finishedTurnCountOf,
  holdReportDrafting,
  recordTurnFailure,
  recordTurnInterruption,
  resumeTurn,
  settleReportDrafting,
  startReportDrafting,
  withOpenSdkTurn,
} from "./turn-progress-fold.ts"
import {
  clearedSdkTurn,
  CLOSED_SDK_TURN,
  finishTurn,
  INITIAL_SPEECH_EXPRESSION,
  turnEnding,
} from "./turn-progress.ts"
import { withoutEndedWorkflowRuns } from "./workflow-run.ts"

/**
 * モデルが何かを出したと言えるイベント。届いたら {@link SessionState.apiTrouble} を下ろす
 * （呼び直しが実った・API のエラーから立て直した合図は別に来ないため）。`step-usage` は
 * 思考だけのステップでも届くので、本文が出る前に「再試行中」を下ろせる。
 */
const MODEL_OUTPUT_EVENT_KINDS: ReadonlySet<SessionEvent["kind"]> = new Set([
  "partial-utterance",
  "utterance",
  "speech",
  "report-drafting",
  "report-draft-component",
  "report",
  "work-plan",
  "tool-started",
  "step-usage",
] satisfies SessionEvent["kind"][])

const MAX_FIRST_REQUEST_TEXT_LENGTH = 2000

/**
 * イベント1件を畳み込んで次の姿を返す。知らない状況でも必ず姿を返す（落ちない）。
 * `at` はイベントが起きた時刻（`StampedEvent.at`）。時計をここで読まない（サーバとブラウザで同じ結果になるようにするため）。
 * 反応の記録（`reaction`）は登録しない。登録するのは `applySessionEvent`。
 * 種類ごとの畳み方は遷移の前の `asideTurn` を読み、`nextAsideTurn` は畳んだあとに1回だけ当てる。
 */
export function advanceSessionState(
  state: SessionState,
  event: SessionEvent,
  at: number,
): SessionState {
  if (!isSessionEventKind(event.kind)) return state
  const clearsApiTrouble =
    MODEL_OUTPUT_EVENT_KINDS.has(event.kind) && state.apiTrouble.kind !== "none"
  const folded = foldSessionEvent(
    clearsApiTrouble ? { ...state, apiTrouble: { kind: "none" } } : state,
    event.kind,
    event,
    at,
  )
  const asideTurn = nextAsideTurn(state.asideTurn, event)
  return asideTurn === state.asideTurn ? folded : { ...folded, asideTurn }
}

/** {@link advanceSessionState} の本体（API の不調を下ろしたあとの姿に、イベント1件を畳む）。 */
function foldSessionEvent<K extends SessionEvent["kind"]>(
  state: SessionState,
  kind: K,
  event: Extract<SessionEvent, { readonly kind: K }>,
  at: number,
): SessionState {
  const folds: SessionEventFolds = SESSION_EVENT_FOLDS
  return folds[kind](state, event, at)
}

const SESSION_EVENT_FOLDS = {
  ...SETTING_FOLDS,
  ...LANE_FOLDS,
  ...DIAGNOSTIC_FOLDS,
  request: (state, event, at) => {
    const carried = carriedLanesOf(state.records, runningRunsOf(state.backgroundTasks), state.tasks)
    const time = { kind: "stamped", at } as const
    const trimmed = trimToRecentTurns(
      [
        ...state.records,
        {
          kind: "request",
          turnId: state.nextTurnId,
          text: event.text,
          images: event.images,
          documents: event.documents,
          time,
        },
        ...(carried.length === 0 ? [] : [{ kind: "lanes-carried", lanes: carried, time } as const]),
      ],
      state.chatMode,
    )
    return {
      ...beginTurn(state, at),
      workflowRuns: withoutEndedWorkflowRuns(
        state.workflowRuns,
        new Set(carried.map((entry) => entry.lane.run)),
      ),
      records: trimmed.records,
      droppedTurnCount: state.droppedTurnCount + trimmed.dropped,
      firstRequestText:
        state.firstRequestText ?? clipWithEllipsis(event.text, MAX_FIRST_REQUEST_TEXT_LENGTH),
    }
  },
  // 走っているターンに届いたものは記録を足すだけにする（SDK ターンの持ち物・吹き出し・書きかけの本文はそのターンのまま）。
  aside: (state, event, at) => ({
    ...(state.asideTurn.running ? state : beginAside(state, at)),
    records: [
      ...state.records,
      {
        kind: "aside",
        text: event.text,
        images: event.images,
        documents: event.documents,
        ...(event.target === undefined ? {} : { target: event.target }),
        time: { kind: "stamped", at },
      },
    ],
  }),
  // 記録を持たないターンの始まり。登録するものが無いだけで、吹き出し・表情・進行中の印は `request` と同じに動かす。
  "turn-started": (state, _event, at) => beginTurn(state, at),
  "turn-resumed": (state, _event, at) => resumeTurn(state, at),
  "partial-utterance": (state, event) => ({
    ...state,
    partialUtterance: state.partialUtterance + event.text,
  }),
  utterance: (state, event) =>
    settleUtterance({
      ...(isBlankText(event.text)
        ? state
        : withOpenSdkTurn(state, (open) => ({
            ...open,
            bodies: { ...open.bodies, utterance: true },
          }))),
      partialUtterance: event.text,
    }),
  speech: advanceBySpeech,
  // サーバの中で `speech` に変わってから届く（`CallReview`）。
  "speak-called": keepState,
  "speak-drawn": keepState,
  "speech-counted": keepState,
  // サーバの中で `work-plan` に変わってから届く（`CallReview`）。
  "work-plan-called": keepState,
  // サーバの中で `CallReview` が受けて捨てる。
  "phase-result-called": keepState,
  "report-counted": keepState,
  "report-drafting": (state, event) => startReportDrafting(state, event.toolUseId),
  "report-draft-component": (state, event) =>
    addDraftComponent(state, event.toolUseId, event.component),
  report: advanceByReport,
  "report-change-summary": withReportChangeSummary,
  "report-verification": withReportVerification,
  "report-map": withReportMap,
  "work-plan": (state, event, at) => ({
    ...state,
    records: [...state.records, workPlanRecordOf(state.records, event, at)],
  }),
  "tool-started": advanceByToolStarted,
  "tool-finished": (state, event, at) => {
    const clipped = clipText(event.content, MAX_TOOL_TEXT_LENGTH)
    return finishTool(
      event.isError
        ? holdReportDrafting(state, event.toolUseId)
        : settleReportDrafting(state, event.toolUseId),
      event.toolUseId,
      event.isError
        ? {
            kind: "failed",
            output: {
              head: clipped.head,
              omittedLength: clipped.omittedLength + (event.omittedLength ?? 0),
            },
          }
        : { kind: "succeeded" },
      at,
    )
  },
  "pending-changed": (state, event, at) => ({
    ...state,
    pending: stampPending(state.pending, event.pending, at),
  }),
  "question-answered": advanceByQuestionAnswered,
  // 書きかけのまま終わったターン（中断など）の本文を捨てず、確定した記録に移す。
  "turn-finished": (state, event, at) => {
    const ending = turnEnding(event.outcome, state.apiTrouble)
    // `diaryWriting` と見直しの欄はここでは動かさない（どちらも会話とは別の使い捨ての問い合わせで並んで進むため）。
    return {
      ...recordTurnInterruption(recordTurnFailure(settleUtterance(state), ending), event.outcome),
      turn: finishTurn(state.turn, at, ending),
      finishedTurnCount: finishedTurnCountOf(state),
      sdkTurn: CLOSED_SDK_TURN,
      apiTrouble: { kind: "none" },
    }
  },
  // `diaryWriting` と見直しの欄はここでは動かさない（`turn-finished` と同じ理由）。
  // 拒否は下げる（一度だけの許可の印を持つ駆動ごと終わったので、答えても通らない）。
  "session-ended": (state, event, at) => ({
    ...settleUtterance(state),
    permissionDenials: [],
    sdkTurn: CLOSED_SDK_TURN,
    endedReason: event.reason,
    turn: finishTurn(state.turn, at, { kind: "ended" }),
    finishedTurnCount: finishedTurnCountOf(state),
    backgroundTasks: [],
    scheduledWakeups: 0,
    workflowSteps: [],
    workflowProgress: [],
    workflowRuns: [],
    apiTrouble: { kind: "none" },
  }),
  // `/clear` で会話が消えたら、画面に残っている前の会話も消す（`records` も空にする）。
  // キャラクター・セッション情報・答え待ちの列は残す（`pending` の正典はサーバの待ち行列なので、状態側で空にすると実際の待ちと食い違う）。
  "conversation-cleared": (state) => ({
    ...state,
    speeches: [],
    speechExpression: INITIAL_SPEECH_EXPRESSION,
    speechCalledInTurn: false,
    sdkTurn: clearedSdkTurn(state.sdkTurn),
    records: [],
    droppedTurnCount: 0,
    firstRequestText: undefined,
    partialUtterance: "",
    welcomeGreeting: { kind: "none" },
  }),
  "conversation-renewed": (state, event, at) => ({
    ...state,
    records: [
      ...state.records,
      { kind: "conversation-renewed", past: event.past, time: { kind: "stamped", at } },
    ],
  }),
  "tasks-changed": (state, event) => ({
    ...state,
    tasks: applyTaskSummaryChange(state.tasks, event.tasks),
  }),
  "recommendation-changed": (state, event) => ({ ...state, recommendation: event.cards }),
  "welcome-greeting-changed": (state, event) => ({ ...state, welcomeGreeting: event.state }),
  "reactions-written": (state, event) => ({
    ...state,
    writtenReactions: { kind: "written", reactions: event.reactions },
  }),
  "waiting-line-due": keepState,
  "welcome-greeting-shown": keepState,
  "intake-reaction-voiced": keepState,
  // `sessionId` もここで決まる（`session-info` は最初の依頼まで届かないので、それまで「いまどのセッションに居るか」を言えるのはこの経路だけ）。
  // 新規に起こしたときは `current` が undefined で、そのときは今の `session` を動かさない。
  // すでに `running` なら `permissionMode` は引き継ぎ、`sessionId` だけ差し替える。`starting` / `identified` からは `sessionId` だけの `identified` になる。
  "sessions-changed": (state, event) => ({
    ...state,
    sessions: event.sessions,
    session:
      event.current === undefined
        ? state.session
        : state.session.kind === "running"
          ? { ...state.session, sessionId: event.current }
          : { kind: "identified", sessionId: event.current },
  }),
  "step-usage": keepState,
  "chat-consolidation-halted": (state, event) => ({
    ...state,
    chatConsolidationHalt: { halted: true, failures: event.failures },
  }),
  "usage-review-started": advanceByUsageReview,
  "usage-review-stage": advanceByUsageReview,
  "usage-review-result": advanceByUsageReview,
  "usage-review-ended": advanceByUsageReview,
  "usage-review-speech": advanceByUsageReview,
  "usage-proposal-run-started": advanceByUsageReview,
  "usage-proposal-run-ended": advanceByUsageReview,
  "usage-proposal-dismissed": advanceByUsageReview,
  "usage-proposal-adopted": advanceByUsageReview,
  "diary-requested": advanceByDiary,
  "diary-drafting": advanceByDiary,
  "diary-stage": advanceByDiary,
  "diary-written": advanceByDiary,
  "diary-failed": advanceByDiary,
} satisfies SessionEventFolds

function advanceByUsageReview(
  state: SessionState,
  event: UsageReviewEvent,
  at: number,
): SessionState {
  return {
    ...state,
    ...applyUsageReviewEvent(
      {
        usageReview: state.usageReview,
        previousUsageReview: state.previousUsageReview,
        usageProposalRun: state.usageProposalRun,
      },
      event,
      at,
    ),
  }
}

function advanceByDiary(state: SessionState, event: DiaryEvent, at: number): SessionState {
  return { ...state, diaryWriting: applyDiaryEvent(state.diaryWriting, event, at) }
}

/** 新しい答え待ちの列に届いた時刻を打つ。前から待っている id は前の時刻のまま。 */
function stampPending(
  previous: readonly StampedPendingAsk[],
  next: readonly PendingAsk[],
  at: number,
): readonly StampedPendingAsk[] {
  return next.map((ask) => ({
    ...ask,
    askedAt: previous.find((waiting) => waiting.id === ask.id)?.askedAt ?? at,
  }))
}
