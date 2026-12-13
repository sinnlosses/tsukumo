// 一覧のレーン1本（見出しとワークプランのフェーズの並び）を組む。

import type { LaneTaskId } from "../../../shared/session/lane.ts"
import { phaseDurationOf } from "../../../shared/session/phase-duration.ts"
import { plannedPhasesOf } from "../../../shared/session/work-plan.ts"
import type { WorkflowRun, WorkflowRunAgent } from "../../../shared/session/workflow-run.ts"
import { formatMeasured } from "../../../shared/utils/elapsed-time.ts"
import { LANE_STATUS_LOOK, laneCountedUntilOf, type LaneView } from "../../domain/lane-view.ts"
import { phaseDurationTextOf } from "../../domain/phase-duration-text.ts"
import type { WorkStripMark } from "../../domain/work-strip-mark.ts"
import { workflowAgentNameOf } from "../../domain/workflow-agent-name.ts"
import { workflowRunElapsedOf } from "../../domain/workflow-run-elapsed.ts"

/** レーンのフェーズ1つ。`duration` は済んだフェーズの所要と今のフェーズの経過、`role` は今のフェーズで走るエージェントの名札（ほかは空）。 */
export type CurrentWorkLanePhase = {
  readonly key: string
  readonly name: string
  readonly state: "done" | "current" | "upcoming"
  readonly skipped: boolean
  readonly duration: string
  readonly role: string
}

/** 一覧のレーン1本。見出し（状態の印・タスク ID・題・経過）と、そのレーンのワークプランのフェーズの並び。 */
export type CurrentWorkLane = {
  readonly key: string
  readonly taskId: LaneTaskId
  readonly title: string
  readonly mark: WorkStripMark
  readonly statusLabel: string
  readonly elapsed: string
  readonly phases: readonly CurrentWorkLanePhase[]
}

/**
 * レーンを開始の順に並べる。所要は {@link laneCountedUntilOf} で閉じ、レーンの経過はその実行のエージェントから求める。
 * 済んだ（マージした）レーンは、全部のフェーズを済みにする。
 */
export function toLanePlanView(
  views: readonly LaneView[],
  options: {
    readonly workflowRuns: readonly WorkflowRun[]
    readonly countedUntil: number
  },
): readonly CurrentWorkLane[] {
  const { workflowRuns, countedUntil } = options
  return views.map((view): CurrentWorkLane => {
    const run = workflowRuns.find((candidate) => candidate.taskId === view.lane.run)
    const agents = run?.agents ?? []
    const elapsed =
      run === undefined ? { kind: "unknown" as const } : workflowRunElapsedOf(run, countedUntil)
    const durationOf = phaseDurationOf(view.trail, {
      kind: "stamped",
      at: run === undefined ? countedUntil : laneCountedUntilOf(view, run, countedUntil),
    })
    const look = LANE_STATUS_LOOK[view.status]
    return {
      key: view.lane.taskId,
      taskId: view.lane.taskId,
      title: view.title,
      mark: look.mark,
      statusLabel: look.label,
      elapsed: elapsed.kind === "known" ? formatMeasured(elapsed) : "",
      phases: plannedPhasesOf(view.plan).map((phase) => {
        const state = view.status === "merged" ? "done" : phase.state
        return {
          key: phase.key,
          name: phase.name,
          state,
          skipped: phase.skipped,
          duration: phaseDurationTextOf({ ...phase, state, duration: durationOf(phase.key) }),
          role: state === "current" ? roleOf(agents, view.plan.phaseIds, phase.index) : "",
        }
      }),
    }
  })
}

/**
 * そのフェーズを受け持つエージェントの名札。エージェントは自分のフェーズから、次にエージェントが載るフェーズの手前までを受け持つので、
 * そのフェーズかそれより前で最も近いフェーズに載ったエージェントのうち、走っているものを優先し、無ければ最後のもの。
 */
function roleOf(
  agents: readonly WorkflowRunAgent[],
  phaseIds: readonly string[],
  phaseIndex: number,
): string {
  const reaching = agents.filter((agent) => {
    const position = phaseIds.indexOf(agent.phaseTitle)
    return position >= 0 && position <= phaseIndex
  })
  const nearest = Math.max(...reaching.map((agent) => phaseIds.indexOf(agent.phaseTitle)))
  const assigned = reaching.filter((agent) => phaseIds.indexOf(agent.phaseTitle) === nearest)
  const agent =
    assigned.findLast(
      (candidate) => candidate.state === "start" || candidate.state === "progress",
    ) ?? assigned.at(-1)
  return agent === undefined ? "" : workflowAgentNameOf(agent)
}
