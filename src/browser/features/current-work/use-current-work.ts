// 札「いまの作業」のロジック。
// tsukumo がいま何をしているかの語と、押すと開く依頼の手順の一覧を組み立てて返す。
// 見た目が受け取れる形へ畳む導出は、`toSummaryView`・`toStepListView` などの純粋な関数が持つ。
//
// 範囲は依頼1つ（`useCurrentTurnSteps` が、最後の依頼より後のツールの記録から導く）。
//
// 開閉の状態はこの hook が1つだけ持ち、どの口から押しても同じ一覧が開く。
// 開閉は `usePopover` に任せ、閉じるたびに「すべて見る」を畳む。

import { useRef, useState, type RefCallback, type RefObject } from "react"

import { isTurnCounting, turnCountedUntil } from "../../../shared/session/turn-elapsed.ts"
import { reportDraftingOf } from "../../../shared/session/turn-progress.ts"
import { laneViewsOf } from "../../domain/lane-view.ts"
import { DEFAULT_CHARACTER_NAME } from "../../domain/portrait-appearance.ts"
import { usePopover } from "../../hooks/use-popover.ts"
import { useNowWhile } from "../../stores/clock.ts"
import { useCurrentTurnSteps } from "../../stores/current-turn-step-list.ts"
import { useInquiryJump } from "../../stores/inquiry-jump.ts"
import { useMainViewTurns } from "../../stores/main-view-turn.ts"
import { navigateTo, useScreen } from "../../stores/screen.tsx"
import { useSession, useTurnRunning } from "../../stores/session.ts"
import { useTurnSelection } from "../../stores/turn-selection.ts"
import { toLanePlanView, type CurrentWorkLane } from "./current-work-lane.ts"
import { WORK_WORD_LABEL, type CurrentWorkState } from "./current-work-state.ts"
import { toBackgroundListView, type CurrentWorkBackgroundList } from "./current-work-step.ts"
import {
  summaryLeadOf,
  toPendingHintView,
  toPhaseView,
  toPlanView,
  toRunningStepView,
  toStepListView,
  toSummaryView,
  type CurrentWorkPendingHint,
  type CurrentWorkPhase,
  type CurrentWorkPlan,
  type CurrentWorkRunningStep,
  type CurrentWorkStepList,
  type CurrentWorkSummary,
} from "./current-work-view.ts"

export type CurrentWork = {
  readonly state: CurrentWorkState
  readonly wordLabel: string
  /** 印（○ / ●）。依頼待ちは中抜きだが、雑談中の依頼待ちだけ埋める（{@link chatIdle}）。 */
  readonly mark: "○" | "●"
  /**
   * 雑談中の依頼待ちか。
   * true のときだけ `wordLabel` が「<名前>とおしゃべり中」になり、印と字の色が `--accent` に変わる（CSS の `[data-chat-idle="true"]`）。
   */
  readonly chatIdle: boolean
  readonly pendingHint: CurrentWorkPendingHint
  /** 札の今のフェーズ（{@link CurrentWorkPhase}）。要約とは別の欄で、要約の判定には関わらない。 */
  readonly phase: CurrentWorkPhase
  /** 札の要約（{@link CurrentWorkSummary}）。答え待ちの質問はこれで実行中の手順を覆う。 */
  readonly summary: CurrentWorkSummary
  readonly runningStep: CurrentWorkRunningStep
  readonly backgroundList: CurrentWorkBackgroundList
  readonly plan: CurrentWorkPlan
  /** 前の依頼から持ち越したレーン。今の依頼のワークプランに足して出す（置き換えない）。 */
  readonly carriedLanes: readonly CurrentWorkLane[]
  readonly stepList: CurrentWorkStepList
  readonly open: boolean
  readonly onToggle: () => void
  /** 一覧を閉じる(フォーカスは動かさない)。 */
  readonly onClose: () => void
  /**
   * 開くボタンの `<button>` を預ける口（Esc で閉じたときのフォーカスの戻り先）。
   * 付いている口を全部集め、Esc のときは全部へ `.focus()` を呼ぶ（見えていない口は `display: none` で効かない）。
   */
  readonly toggleRef: RefCallback<HTMLButtonElement>
}

/** `boundaryRef` の箱の外を押すと一覧を閉じる。一覧を出さない呼び先は渡さない。 */
export function useCurrentWork(boundaryRef?: RefObject<HTMLElement | null>): CurrentWork {
  const emptyRef = useRef<HTMLElement>(null)
  const endedReason = useSession((session) => session.state.endedReason)
  const pending = useSession((session) => session.state.pending)
  const turnInProgress = useTurnRunning()
  const turnStepList = useCurrentTurnSteps()
  const backgroundTasks = useSession((session) => session.state.backgroundTasks)
  const diaryWriting = useSession((session) => session.state.diaryWriting)
  const reportDrafting = useSession((session) => reportDraftingOf(session.state.sdkTurn))
  const chatMode = useSession((session) => session.state.chatMode)
  const characterName = useSession((session) => session.state.character?.name)
  const turn = useSession((session) => session.state.turn)
  const workflowRuns = useSession((session) => session.state.workflowRuns)
  const tasks = useSession((session) => session.state.tasks)
  const turns = useMainViewTurns()
  const cwd = useSession((session) => session.state.cwd)
  const screen = useScreen()
  const { activeTurnId, newestTurnId, selectTurn } = useTurnSelection()
  const requestInquiryJump = useInquiryJump((state) => state.requestJump)

  const [expanded, setExpanded] = useState(false)
  const { open, onToggle, close, toggleRef } = usePopover({
    rootRef: boundaryRef ?? emptyRef,
    onReset: () => setExpanded(false),
  })
  const laneViews =
    turnStepList.kind === "turn"
      ? laneViewsOf(turnStepList.lanes, turnStepList.plan, backgroundTasks, {
          lanes: turnStepList.carriedLanes,
          tasks,
        })
      : []
  const now = useNowWhile(
    open && laneViews.length > 0 && isTurnCounting(turn, backgroundTasks.length),
  )

  function onToggleExpanded(): void {
    setExpanded((wasExpanded) => !wasExpanded)
  }

  // お伺いへ。一覧を閉じ、ほかの画面を見ていれば会話の画面へ戻し、過去のやり取りを見ていれば最新へ戻してから、メインビューのお伺いのカードまでスクロールさせる。
  function onGoToInquiry(): void {
    close()
    if (screen !== "conversation") {
      navigateTo("conversation")
    }
    if (newestTurnId !== undefined && activeTurnId !== newestTurnId) {
      selectTurn(newestTurnId)
    }
    requestInquiryJump({ focus: false })
  }

  const ownLaneViews = laneViews.filter((view) => view.origin === undefined)
  const carriedLaneViews = laneViews.filter((view) => view.origin !== undefined)
  const laneOptions = {
    workflowRuns,
    countedUntil: turnCountedUntil(turn, backgroundTasks.length, now),
    originTitleOf: (turnId: number) =>
      turns.find((candidate) => candidate.id === turnId)?.request?.text ?? "",
  }

  const sessionEnded = endedReason !== undefined
  const firstPending = pending[0]

  const state: CurrentWorkState = sessionEnded
    ? "stopped"
    : firstPending !== undefined
      ? "pending"
      : turnInProgress
        ? "running"
        : diaryWriting.kind === "writing"
          ? "diary"
          : backgroundTasks.length > 0
            ? "background"
            : "idle"

  // 雑談中の依頼待ちだけ「<名前>とおしゃべり中」に変える。
  // 答え待ち・作業中・止まっているは、雑談中でもそのまま意味を持つ語なので変えない。
  const chatIdle = state === "idle" && chatMode

  const runningStep = toRunningStepView(turnStepList, state, cwd)

  return {
    state,
    wordLabel: chatIdle
      ? `${characterName ?? DEFAULT_CHARACTER_NAME}とおしゃべり中`
      : WORK_WORD_LABEL[state],
    mark: state === "idle" && !chatIdle ? "○" : "●",
    chatIdle,
    pendingHint: toPendingHintView(state, onGoToInquiry),
    phase: toPhaseView(turnStepList, state),
    summary: toSummaryView(
      state,
      summaryLeadOf(state, pending, diaryWriting),
      runningStep,
      backgroundTasks,
      reportDrafting,
    ),
    runningStep,
    backgroundList: toBackgroundListView(
      backgroundTasks.filter((task) => !laneViews.some((view) => view.lane.run === task.taskId)),
    ),
    plan:
      ownLaneViews.length > 0
        ? {
            kind: "lanes",
            headingLabel: turnInProgress ? "この依頼のレーン" : "前の依頼のレーン",
            lanes: toLanePlanView(ownLaneViews, laneOptions),
          }
        : toPlanView(turnStepList, turnInProgress),
    carriedLanes: toLanePlanView(carriedLaneViews, laneOptions),
    stepList: toStepListView(turnStepList, {
      turnInProgress,
      expanded,
      onToggleExpanded,
      ...(cwd === undefined ? {} : { cwd }),
    }),
    open,
    onToggle,
    onClose: close,
    toggleRef,
  }
}
