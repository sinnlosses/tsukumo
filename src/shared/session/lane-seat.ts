// 決着していないレーンの並びと、レーンを見分ける席の番号の割り当て。
// 左のセッションのサイドバーが起点の行の下に並べるレーンの源。

import { runningRunsOf, unsettledLanesOf } from "./lane-work-plan.ts"
import type { LaneTaskId } from "./lane.ts"
import type { SessionState } from "./session-state.ts"
import { workSegmentsOf } from "./work-segment.ts"
import type { LaneSeat } from "./workflow-state.ts"

/** サイドバーの入れ子の行1本ぶん。 */
export type SeatedLane = {
  readonly taskId: LaneTaskId
  readonly title: string
  readonly seat: number
  /** レーンのワークプランの位置「2/4」。出せないときは空。 */
  readonly position: string
  /** レーンの最新の声。まだ `speak` が無ければ無い。 */
  readonly speech?: string
}

type LaneSource = Pick<SessionState, "records" | "backgroundTasks" | "tasks">

/** 決着していない（動いているか、マージを待っている）レーンを席の順に並べる。 */
export function seatedLanesOf(
  state: LaneSource & Pick<SessionState, "laneSeats" | "workflowRuns">,
): readonly SeatedLane[] {
  return unsettledSeatLanesOf(state)
    .flatMap(({ lane, plan, title }) => {
      const seat = state.laneSeats.find((entry) => entry.taskId === lane.taskId)?.seat
      if (seat === undefined) {
        return []
      }
      const { position } = workSegmentsOf(plan, { asking: false, finished: false })
      const speech = state.workflowRuns.find((run) => run.taskId === lane.run)?.latestSpeech?.text
      return [
        {
          taskId: lane.taskId,
          title,
          seat,
          position: position.kind === "shown" ? position.text : "",
          ...(speech === undefined ? {} : { speech }),
        },
      ]
    })
    .toSorted((a, b) => a.seat - b.seat)
}

/**
 * 開始したレーン `taskId` に席を割り当てた並び。`state` は開始を登録する前の状態。
 * まだ決着していないレーンの走り直しは前の番号を保ち、それ以外（決着したレーンの走り直しを含む）は
 * 決着していないレーンが使っていない最小の番号へ座らせる。
 */
export function seatStartedLane(
  state: LaneSource & Pick<SessionState, "laneSeats">,
  taskId: LaneTaskId,
): readonly LaneSeat[] {
  const unsettled = new Set(unsettledSeatLanesOf(state).map(({ lane }) => lane.taskId))
  const taken = new Set(
    state.laneSeats
      .filter((entry) => entry.taskId !== taskId && unsettled.has(entry.taskId))
      .map((entry) => entry.seat),
  )
  const previous = unsettled.has(taskId)
    ? state.laneSeats.find((entry) => entry.taskId === taskId)?.seat
    : undefined
  // タスク一覧が読めなくなると、決着したレーンが未決着へ戻って番号が重なりうるので、空きも確かめる。
  const seat = previous !== undefined && !taken.has(previous) ? previous : smallestFree(taken)
  return [...state.laneSeats.filter((entry) => entry.taskId !== taskId), { taskId, seat }]
}

function smallestFree(taken: ReadonlySet<number>, candidate = 1): number {
  return taken.has(candidate) ? smallestFree(taken, candidate + 1) : candidate
}

/** 持ち越したレーンと今の依頼のレーンを通した、決着していないレーンの並び。 */
function unsettledSeatLanesOf({ records, backgroundTasks, tasks }: LaneSource) {
  const { own, carried } = unsettledLanesOf(records, runningRunsOf(backgroundTasks), tasks)
  return [...carried, ...own]
}
