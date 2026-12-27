// `<WorkStrip>` のロジック。いちばん新しい依頼のワークプラン・走っている手順・答え待ち・再試行を、帯に出す形へ畳む。
// レーンのある依頼では、見出し・区間・目安の残りは出しているレーンのワークプランで、「手順」の詳細はレーンを並べて出しているレーンだけを開く。

import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import type { RemainingEstimate } from "../../../../../../../shared/session/remaining-estimate.ts"
import {
  elapsedTextAt,
  turnCountedUntil,
} from "../../../../../../../shared/session/turn-elapsed.ts"
import { workSegmentsOf } from "../../../../../../../shared/session/work-segment.ts"
import type { WorkStripMark } from "../../../../../../../shared/session/work-strip-mark.ts"
import type { WorkStripResult } from "../../../../../../../shared/session/work-strip-status.ts"
import { LANE_STATUS_LOOK } from "../../../../../../domain/lane-view.ts"
import { finalPhaseTimesOf } from "../../../../../../domain/main-view/main-view-report-body.ts"
import type { PhaseTimesView } from "../../../../../../domain/report/report-phase-time.ts"
import { useNowWhile } from "../../../../../../stores/clock.ts"
import { useMainViewTurns } from "../../../../../../stores/main-view-turn.ts"
import {
  readingLabelOf,
  readingSectionOf,
  useReadingSection,
} from "../../../../../../stores/reading-section.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { type PhaseRecap, phaseRecapsOf } from "../../../domain/phase-recap.ts"
import { mainRowShownOf, type ShownLane } from "../../../domain/shown-lane.ts"
import { useLanePick } from "../../../stores/lane-pick.ts"
import { MAIN_SHEET, useWorkStripSteps } from "../../../stores/work-strip-step-list.ts"
import type { WorkStripSectioning } from "../domain/lane-diagram.ts"
import { type LanePickModel, lanePickModelOf } from "../domain/lane-pick-option.ts"
import { MAIN_ROW_ID } from "../domain/lane-section.ts"
import {
  type StepsActions,
  type WorkStripSteps,
  type WorkStripStepsLanes,
  workStripStepsOf,
} from "../domain/work-strip-step-list.ts"
import { useWorkStripSource } from "./use-work-strip-source.ts"

/**
 * 帯の上段のタブと「ほか」の一覧。レーンを出していない依頼（レーンが無い・全部のレーンが決着した）は `none`。
 * `onPick` は一覧で、`onPickTab` はタブで選んだとき。どちらもフェーズの詳細を閉じ、`onPick` だけが開いている「手順」の面へフォーカスを移す。
 */
export type WorkStripLanePick =
  | { readonly kind: "none" }
  | (Extract<LanePickModel, { readonly kind: "lanes" }> & {
      readonly onPick: (taskId: LaneTaskId) => void
      readonly onPickTab: (taskId: LaneTaskId) => void
    })

/**
 * 帯に出す形。`mark` は状態の印の形、`headLabel` はその右の見出し、`statement` は見出しの右の一文（作業中・バックグラウンドで作業中は空。止めたレーンを出しているあいだは止めた事情）。
 *
 * - `none`: 帯ごと出さない（本文が1つも無いまま閉じた依頼と、ワークプランも働きも無いとき）
 * - `working`: 中身が働くあいだ。送った直後から出す。見出しは今のフェーズの名前（ワークプランが届く前は「作業中」）
 * - `finished`: 中身がレポートに入れ替わったあと。状態の見出しの1行
 *
 * `result` は状態の印の状態。`working` は作業中・答え待ち・バックグラウンドで作業中（ターンが終わってバックグラウンドタスクだけ残る）、`finished` は完了・答え待ち・止めた・失敗。
 */
export type WorkStripModel =
  | { readonly kind: "none" }
  | {
      readonly kind: "working"
      readonly result: WorkStripResult
      /** 列を畳んでいるあいだの「いま: <節>」。出さないときは空。 */
      readonly readingLabel: string
      readonly mark: WorkStripMark
      readonly headLabel: string
      /** 狭い頭で `headLabel` が収まらないときに替える短い語。縮めないときは `headLabel` と同じ。 */
      readonly shortHeadLabel: string
      readonly statement: string
      readonly statementTone: "quiet" | "ng"
      /** 位置の右に出す目安の残り。出さないときは `none`。 */
      readonly estimate: RemainingEstimate
      readonly steps: WorkStripSteps
      readonly lanePick: WorkStripLanePick
    }
  | {
      readonly kind: "finished"
      readonly result: WorkStripResult
      readonly readingLabel: string
      readonly mark: WorkStripMark
      readonly headLabel: string
      readonly shortHeadLabel: string
      readonly statement: string
      readonly statementTone: "quiet" | "ng"
      readonly estimate: RemainingEstimate
      readonly steps: WorkStripSteps
      readonly lanePick: WorkStripLanePick
    }

const NO_PHASE_TIMES = { kind: "none" } as const satisfies PhaseTimesView

const NO_ESTIMATE = { kind: "none" } as const satisfies RemainingEstimate

const NO_RECAPS = new Map<string, PhaseRecap>()

const NO_LANES = { kind: "none" } as const satisfies WorkStripStepsLanes

export function useWorkStrip(): WorkStripModel {
  const source = useWorkStripSource()
  const opened = useWorkStripSteps((state) => state.opened)
  const toggle = useWorkStripSteps((state) => state.toggle)
  const resetTouch = useWorkStripSteps((state) => state.resetTouch)
  const openSheet = useWorkStripSteps((state) => state.openSheet)
  const expandDone = useWorkStripSteps((state) => state.expandDone)
  const unfoldStage = useWorkStripSteps((state) => state.unfoldStage)
  const selectAgent = useWorkStripSteps((state) => state.selectAgent)
  const openStage = useWorkStripSteps((state) => state.openStage)
  const closeStage = useWorkStripSteps((state) => state.closeStage)
  const expandHand = useWorkStripSteps((state) => state.expandHand)
  const closePhase = useWorkStripSteps((state) => state.closePhase)
  const landOnLane = useWorkStripSteps((state) => state.landOnLane)
  const pickLane = useLanePick((state) => state.pickLane)
  const pickMain = useLanePick((state) => state.pickMain)
  const turns = useMainViewTurns()
  const workflowRuns = useSession((session) => session.state.workflowRuns)
  const models = useSession((session) => session.state.modelEffortSupport)
  const cwd = useSession((session) => session.state.cwd)
  const now = useNowWhile(source.kind === "shown" && source.counting)
  // 狭い画面は帯の幅が足りず、経過と「手順」を押し出すので出さない。
  const readingLabel = useReadingSection((state) =>
    state.outlineCollapsed && source.kind === "shown" && !source.phoneWidth
      ? readingLabelOf(readingSectionOf(state))
      : "",
  )

  if (source.kind === "hidden") {
    return { kind: "none" }
  }

  const { turnStepList, result, turn, backgroundTasks, working, exchange, overview } = source
  const { plan } = turnStepList
  const { status } = overview
  const list: WorkStripSteps["list"] =
    opened.kind === "steps" && opened.exchange === exchange
      ? {
          kind: "open",
          landing: opened.landing,
          ...(opened.touch === undefined ? {} : { touch: opened.touch }),
          ...(opened.openedOwner === undefined ? {} : { openedOwner: opened.openedOwner }),
        }
      : { kind: "closed" }
  const elapsedLabel = `${overview.elapsed.word} ${elapsedTextAt(overview.elapsed.origin, now)}`
  const countedUntil = turnCountedUntil(turn, backgroundTasks.length, now)
  const recaps =
    list.kind === "closed"
      ? NO_RECAPS
      : phaseRecapsOf(turnStepList.trail, { kind: "stamped", at: countedUntil })
  const { lane } = source
  const mainRow = mainRowShownOf(lane.kind === "none" ? [] : lane.views, plan)
  const originTitleOf = (turnId: number): string =>
    turns.find((candidate) => candidate.id === turnId)?.request?.text ?? ""
  const mainRowMaterial = mainRow
    ? { mainRow: { main: plan, title: source.newestTurn?.request?.text ?? "" } }
    : {}
  const pickModel = lanePickModelOf(lane, { ...mainRowMaterial, originTitleOf })
  const shownTaskId =
    lane.kind === "lane" ? lane.view.lane.taskId : lane.kind === "main" ? MAIN_ROW_ID : undefined
  const pickShown = (taskId: LaneTaskId): boolean => {
    if (taskId !== shownTaskId) {
      resetTouch(exchange)
    }
    if (taskId === MAIN_ROW_ID) {
      pickMain(exchange)
      closePhase()
      return true
    }
    const run =
      lane.kind === "lane" || lane.kind === "main"
        ? lane.views.find((v) => v.lane.taskId === taskId)?.lane.run
        : undefined
    if (pickModel.kind === "none" || run === undefined) {
      return false
    }
    const option = pickModel.options.find((candidate) => candidate.taskId === taskId)
    pickLane(exchange, taskId, run, option?.settled ?? false)
    closePhase()
    return true
  }
  const onPick = (taskId: LaneTaskId): void => {
    if (pickShown(taskId)) {
      landOnLane(exchange)
    }
  }
  // 面の中を触ったら、追随で別のレーンへ替わって読んでいる行が閉じないよう、出ているレーンを選んだことにする。
  const holdShownLane = (): void => {
    if (lane.kind === "lane") {
      const { taskId, run } = lane.view.lane
      pickLane(exchange, taskId, run, LANE_STATUS_LOOK[lane.view.status].settled)
    }
  }
  const sheetPressOf: StepsActions["sheetPressOf"] = (owner) => ({
    onExpandDone: () => {
      holdShownLane()
      expandDone(exchange, owner)
    },
    onUnfoldStage: (key) => {
      holdShownLane()
      unfoldStage(exchange, owner, key)
    },
    onAgentPress: (run, index) => {
      holdShownLane()
      selectAgent(exchange, owner, run, index)
    },
    onOpenStage: (key) => {
      holdShownLane()
      openStage(exchange, owner, { sheet: "open", key })
    },
    onOpenMainStage: (key) => {
      holdShownLane()
      openStage(exchange, owner, { sheet: "main", key })
    },
    onCloseStage: () => {
      closeStage(exchange, owner)
    },
    onExpandHand: (key) => {
      holdShownLane()
      expandHand(exchange, owner, key)
    },
  })
  const steps = workStripStepsOf({
    ...(cwd === undefined ? {} : { cwd }),
    list,
    steps: turnStepList.steps,
    segments: workSegmentsOf(plan, {
      asking: result === "awaiting-answer",
      finished: result === "done",
    }).segments,
    result,
    recaps,
    finished: !working,
    phaseTimes:
      source.newestTurn === undefined || working
        ? NO_PHASE_TIMES
        : finalPhaseTimesOf(source.newestTurn),
    backgroundTasks,
    workflowRuns,
    phaseIds: plan.kind === "planned" ? plan.phaseIds : [],
    lanes: stepsLanesOf(lane, countedUntil, { ...mainRowMaterial, originTitleOf }),
    models,
    now,
    elapsedLabel,
    actions: {
      onToggle: () => {
        toggle(exchange)
      },
      onPickLane: onPick,
      onOpenSheet: (owner) => {
        openSheet(exchange, owner)
      },
      sheetPressOf,
    },
  })
  const lanePick: WorkStripLanePick =
    pickModel.kind === "none" ? pickModel : { ...pickModel, onPick, onPickTab: pickShown }

  if (!working) {
    return {
      kind: "finished",
      result,
      readingLabel,
      mark: status.mark,
      headLabel: status.heading,
      shortHeadLabel: status.shortHeading,
      statement: status.statement,
      statementTone: status.statementTone,
      estimate: NO_ESTIMATE,
      steps,
      lanePick,
    }
  }

  return {
    kind: "working",
    result,
    readingLabel,
    mark: status.mark,
    headLabel: status.heading,
    shortHeadLabel: status.shortHeading,
    statement: status.statement,
    statementTone: status.statementTone,
    estimate: overview.estimate,
    steps,
    lanePick,
  }
}

function stepsLanesOf(
  lane: ShownLane,
  countedUntil: number,
  sectioning: WorkStripSectioning,
): WorkStripStepsLanes {
  switch (lane.kind) {
    case "none":
      return NO_LANES
    case "all-settled":
      return { kind: "lanes", views: lane.views, countedUntil, sectioning }
    case "main":
      return { kind: "lanes", views: lane.views, shown: MAIN_SHEET, countedUntil, sectioning }
    case "lane":
      return {
        kind: "lanes",
        views: lane.views,
        shown: { kind: "lane", run: lane.view.lane.run },
        countedUntil,
        sectioning,
      }
  }
}
