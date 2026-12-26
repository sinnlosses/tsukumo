// タブの題の組み立て。答え待ちがあるあいだは全セッションのその数、無ければ描いているセッションの状態の印を頭に付ける。
// 作業中だけは印の後ろに、位置と今のフェーズの名前（「2/4 名前」）を足す。

import { roomStatusOf, type TurnResult } from "../../../../shared/session/conversation-moment.ts"
import type { LaneStatus, LaneTaskId } from "../../../../shared/session/lane.ts"
import { currentPhaseOf, type LatestWorkPlan } from "../../../../shared/session/work-plan.ts"
import { workSegmentsOf } from "../../../../shared/session/work-segment.ts"
import { MERGED_HEADING, stoppedHeadingOf } from "../../../../shared/session/work-strip-status.ts"
import { ROOM_STATUS_MARKS } from "../../../domain/room-status-mark.ts"

/**
 * 答え待ちが無いときの、題の頭の印（付けないなら空）。
 * 状態の語（`roomStatusOf`）の記号で、完了・止めたは隠れているあいだに終わったときだけ。
 */
export function tabTitleMarkOf(input: {
  readonly newestResult: TurnResult
  readonly endedWhileHidden: boolean
}): string {
  const status = roomStatusOf({ pendingActive: false, newestResult: input.newestResult })
  switch (status) {
    case "none":
    case "awaiting-answer":
      return ""
    case "done":
    case "stopped":
      return input.endedWhileHidden ? ROOM_STATUS_MARKS[status].mark : ""
    case "working":
    case "failed":
      return ROOM_STATUS_MARKS[status].mark
  }
}

/**
 * 結果が変わった時点で、「隠れているあいだに終わった」かを決める。
 * 作業中か答え待ちから完了・止めたへ変わり、そのときページが隠れていたときだけ真。
 * 読み込み直後の結果（変わっていない）は真にしない。
 */
export function endedWhileHiddenOf(
  previous: TurnResult,
  next: TurnResult,
  hidden: boolean,
): boolean {
  const wasOpen = previous === "working" || previous === "awaiting-answer"
  return hidden && wasOpen && (next === "done" || next === "stopped")
}

/**
 * 作業中の題に足す「2/4 今のフェーズの名前」。足さないときは空。
 * 作業中でワークプランがあり、今のフェーズがあるときだけ。位置はプログレスバーと同じ区間の数え方。
 * `lane` はプログレスバーに出ているレーン（無ければ省く）で、あればそのレーンのワークプランで導き、頭にタスク ID を空白で足す。
 */
export function tabTitleProgressOf(input: {
  readonly newestResult: TurnResult
  readonly plan: LatestWorkPlan
  readonly lane?: TabTitleLane
}): string {
  if (input.newestResult !== "working") {
    return ""
  }
  const { lane } = input
  const plan = lane === undefined ? input.plan : lane.plan
  const phase = currentPhaseOf(plan)
  if (lane?.status === "merged") {
    return `${lane.taskId} ${MERGED_HEADING}`
  }
  if (lane?.status === "stopped") {
    return `${lane.taskId} ${stoppedHeadingOf(phase.kind === "phase" ? phase.name : "")}`
  }
  const { position } = workSegmentsOf(plan, { asking: false, finished: false })
  if (phase.kind !== "phase" || position.kind !== "shown") {
    return ""
  }
  const text = `${position.text} ${phase.name}`
  return lane === undefined ? text : `${lane.taskId} ${text}`
}

/** 題に出すレーン。プログレスバーに出ているレーンのタスク ID とそのワークプラン。 */
export type TabTitleLane = {
  readonly taskId: LaneTaskId
  readonly plan: LatestWorkPlan
  readonly status: LaneStatus
}

/** 題を組む。印が空なら元の題のまま。足す文があれば印と元の題のあいだに「 · 」で挟む。 */
export function tabTitleOf(originalTitle: string, mark: string, progress = ""): string {
  if (mark === "") {
    return originalTitle
  }
  return progress === "" ? `${mark} ${originalTitle}` : `${mark} ${progress} · ${originalTitle}`
}

/** 答え待ちのセッションがあるあいだの題。`awaiting` は1以上。 */
export function awaitingTabTitleOf(originalTitle: string, awaiting: number): string {
  return `? ${String(awaiting)} · ${originalTitle}`
}
