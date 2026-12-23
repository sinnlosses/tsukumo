// 同じやり取り（最後の `request` より後）の中で、前にある記録から後ろの記録へ持ち回すもの。
// フェーズの所要を計る記録の並びだけは、止めて再開した依頼をまたいで持ち回す。
// 記録を前から1回なぞるあいだに順に登録し、記録ごとに頭から探し直さないために置く。

import { advanceLaneTrail, type LaneWorkPlan } from "../../../shared/session/lane-work-plan.ts"
import type { LaneTaskId } from "../../../shared/session/lane.ts"
import type { RecordTime, SessionRecord } from "../../../shared/session/session-record.ts"
import { isWorkPlanRecord, workPlanOf } from "../../../shared/session/work-plan-fold.ts"
import {
  advanceWorkPlanTrail,
  EMPTY_WORK_PLAN_TRAIL,
  type WorkPlanTrail,
} from "../../../shared/session/work-plan-trail.ts"
import type { LatestWorkPlan } from "../../../shared/session/work-plan.ts"
import { bashCommandOf, isToolRecord, toolRecordDuration, type ToolDuration } from "../turn-step.ts"

type WorkPlanRecord = Extract<SessionRecord, { readonly kind: "work-plan" }>
type ToolRecord = Extract<SessionRecord, { readonly kind: "tool" }>
type LaneWorkPlanRecord = Extract<SessionRecord, { readonly kind: "lane-work-plan" }>

/** レーン1本の最後の `lane-work-plan` の記録と、そのレーンのフェーズの所要を計る並び。 */
export type LaneContext = {
  readonly record: LaneWorkPlanRecord
  readonly trail: WorkPlanTrail
}

/**
 * 持ち回すもの。
 * `lanes` はレーンのタスクの ID ごとの {@link LaneContext}。
 * `plan` は最後の `work-plan` の記録、`trail` はフェーズの所要を計る記録の並び、`bashByCommand` はコマンドごとの最後の Bash の `tool` の記録。
 */
export type TurnContext = {
  readonly plan: WorkPlanRecord | "none"
  readonly trail: WorkPlanTrail
  readonly bashByCommand: ReadonlyMap<string, ToolRecord>
  readonly bashCountByCommand: ReadonlyMap<string, number>
  readonly lanes: ReadonlyMap<LaneTaskId, LaneContext>
  /** 直前の `request` の前にあったレーン。続く `lanes-carried` が持ち越すレーンの文脈を引き継ぐために持つ。 */
  readonly retiredLanes: ReadonlyMap<LaneTaskId, LaneContext>
}

export const EMPTY_TURN_CONTEXT = {
  plan: "none",
  trail: EMPTY_WORK_PLAN_TRAIL,
  bashByCommand: new Map<string, ToolRecord>(),
  bashCountByCommand: new Map<string, number>(),
  lanes: new Map<LaneTaskId, LaneContext>(),
  retiredLanes: new Map<LaneTaskId, LaneContext>(),
} as const satisfies TurnContext

/**
 * `record` を1件なぞったあとの文脈。`request` で `trail` のほかは空に戻る（`trail` は {@link advanceWorkPlanTrail}）。
 * レーンの文脈だけは `retiredLanes` に預け、続く `lanes-carried` の記録が持ち越すレーンの分を `lanes` へ戻す。
 */
export function advanceTurnContext(context: TurnContext, record: SessionRecord): TurnContext {
  const trail = advanceWorkPlanTrail(context.trail, record)
  if (record.kind === "request") {
    return { ...EMPTY_TURN_CONTEXT, trail, retiredLanes: context.lanes }
  }
  if (record.kind === "lanes-carried") {
    return {
      ...context,
      lanes: new Map(
        record.lanes.map(({ lane, plan }) => [
          lane.taskId,
          context.retiredLanes.get(lane.taskId) ?? carriedLaneContext({ lane, plan }, record.time),
        ]),
      ),
      retiredLanes: new Map(),
    }
  }
  if (isWorkPlanRecord(record)) {
    return { ...context, plan: record, trail }
  }
  if (record.kind === "lane-work-plan") {
    const { taskId } = record.lane
    const previous = context.lanes.get(taskId)
    return {
      ...context,
      lanes: new Map([
        ...context.lanes,
        [
          taskId,
          {
            record,
            trail: advanceLaneTrail(previous?.trail ?? EMPTY_WORK_PLAN_TRAIL, record, taskId),
          },
        ],
      ]),
    }
  }
  if (record.kind === "report" && context.lanes.size > 0) {
    return {
      ...context,
      trail,
      lanes: new Map(
        [...context.lanes].map(([taskId, lane]) => [
          taskId,
          { ...lane, trail: advanceLaneTrail(lane.trail, record, taskId) },
        ]),
      ),
    }
  }
  if (isToolRecord(record) && record.name === "Bash") {
    const command = bashCommandOf(record.input)
    return {
      ...context,
      bashByCommand: new Map([...context.bashByCommand, [command, record]]),
      bashCountByCommand: new Map([
        ...context.bashCountByCommand,
        [command, (context.bashCountByCommand.get(command) ?? 0) + 1],
      ]),
    }
  }
  return trail === context.trail ? context : { ...context, trail }
}

/** 文脈の範囲で最後に渡されたワークプラン。 */
export function latestWorkPlanOf(context: TurnContext): LatestWorkPlan {
  return context.plan === "none" ? { kind: "none" } : workPlanOf(context.plan)
}

/** `command` をそのまま打った最後の Bash の記録。無ければ `none`。 */
export function lastBashOf(context: TurnContext, command: string): ToolRecord | "none" {
  return context.bashByCommand.get(command) ?? "none"
}

/** 同じやり取りで `command` をそのまま打った Bash の回数。打っていなければ 0。 */
export function bashCommandRuns(context: TurnContext, command: string): number {
  return context.bashCountByCommand.get(command) ?? 0
}

/** `command` をそのまま打った最後の Bash の所要時間。無ければ `unknown`。 */
export function bashCommandDuration(context: TurnContext, command: string): ToolDuration {
  const matched = lastBashOf(context, command)
  return matched === "none" ? { kind: "unknown" } : toolRecordDuration(matched)
}

/** 前の依頼のレーンの記録が残っていない持ち越したレーン（古い依頼の記録を落としたあと）の文脈。持ち越した時点のワークプランを最初の記録とみなす。 */
function carriedLaneContext({ lane, plan }: LaneWorkPlan, time: RecordTime): LaneContext {
  const record: LaneWorkPlanRecord = { ...plan, kind: "lane-work-plan", lane, time }
  return {
    record,
    trail: advanceLaneTrail(EMPTY_WORK_PLAN_TRAIL, record, lane.taskId, "continues"),
  }
}
