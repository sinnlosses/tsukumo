// 「手順」の面の1段の図の形を組む。上段の段はピルの区間と同じ並びで、下段の帯の群は段の位置と幅を持つ。

import type { ModelEffortSupport } from "../../../../../../../shared/session/session-event-setting.ts"
import type {
  WorkSegmentState,
  WorkStripSegment,
} from "../../../../../../../shared/session/work-segment.ts"
import type { WorkflowRun } from "../../../../../../../shared/session/workflow-run.ts"
import {
  formatMeasured,
  type MeasuredTime,
  totalOf,
} from "../../../../../../../shared/utils/elapsed-time.ts"
import { phaseDurationTextOf } from "../../../../../../domain/phase-duration-text.ts"
import type { PhaseRecap } from "../../../domain/phase-recap.ts"
import { type AgentBandGroup, bandGroupsOf } from "./band-group.ts"

/** 1段の図。`stages` はピルの区間と同じ並びで、`phaseIds` で引けない群の段を後ろに足す。`groups` は段の左から右の順で、範囲はどの2つも重ならない。 */
export type OneRowDiagram = {
  readonly stages: readonly DiagramStage[]
  /** 先頭から `count` 個の済んだ段を線だけにする印。`total` は全部の所要を測れたときの計で、測れなければ空。 */
  readonly doneFold?: { readonly count: number; readonly total: string }
  readonly groups: readonly AgentBandGroup[]
}

/** 段1つ。`key` は区間の `key`（引けない群の段は群の鍵）。`duration` は「1分40秒」「20秒〜」で、測れない段とこれからの段は空。 */
export type DiagramStage = {
  readonly key: string
  readonly name: string
  readonly state: WorkSegmentState
  readonly duration: string
}

/**
 * 図の材料。`segments` はピルと同じ引数の `workSegmentsOf` の区間、`recaps` は段の所要の元。
 * `finished` は済んだ段を畳まない印。
 * `unfolded` は「ほか n 件」を開いた群の鍵。
 */
type OneRowDiagramInput = {
  readonly run: WorkflowRun
  readonly segments: readonly WorkStripSegment[]
  readonly recaps: ReadonlyMap<string, PhaseRecap>
  readonly phaseIds: readonly string[]
  readonly finished: boolean
  readonly unfolded: readonly string[]
  readonly models: readonly ModelEffortSupport[]
}

/** 作業中にこの数以上の済んだ段が先頭から続いたら、線だけにする。 */
const DONE_FOLD_FROM = 4

const STAGE_NAME_SEPARATOR = "・"

const UNKNOWN = { kind: "unknown" } as const satisfies MeasuredTime

/**
 * 1段の図を組む。段はフェーズを持つ区間で、平らなフェーズの位置から段の位置を引く表で、エージェントの置き場を引く。
 */
export function oneRowDiagramOf(input: OneRowDiagramInput): OneRowDiagram {
  const planned = input.segments.filter((segment) => segment.phases.length > 0)
  const stageAt = new Map(
    planned.flatMap((segment, position) =>
      segment.phases.map((phase) => [phase.index, position] as const),
    ),
  )
  const measured = planned.map((segment) => stageMeasuredOf(segment, input.recaps))
  const plannedStages = planned.map((segment, position): DiagramStage => ({
    key: segment.key,
    name: segment.phases.map((phase) => phase.name).join(STAGE_NAME_SEPARATOR),
    state: segment.state,
    duration: phaseDurationTextOf({
      state: segment.state,
      skipped: segment.phases.every((phase) => phase.skipped),
      duration: measured[position] ?? UNKNOWN,
    }),
  }))
  const { groups, appended } = bandGroupsOf({
    run: input.run,
    phaseIds: input.phaseIds,
    stageAt,
    planned: plannedStages,
    unfolded: input.unfolded,
    models: input.models,
  })
  const doneFold = input.finished ? undefined : doneFoldOf(plannedStages, measured)
  return {
    stages: [...plannedStages, ...appended.map((stage) => ({ ...stage, duration: "" }))],
    ...(doneFold === undefined ? {} : { doneFold }),
    groups: groups.toSorted((left, right) => left.first - right.first),
  }
}

/** 段の所要。1フェーズの段はそのフェーズの所要、並列の段はメンバー全部が測れたときの最大で、1つでも測れなければ不明。 */
export function stageMeasuredOf(
  segment: WorkStripSegment,
  recaps: ReadonlyMap<string, PhaseRecap>,
): MeasuredTime {
  const durations = segment.phases.map((phase) => recaps.get(phase.recapKey)?.duration ?? UNKNOWN)
  const known = durations.flatMap((duration) =>
    duration.kind === "known" ? [duration.milliseconds] : [],
  )
  return known.length === durations.length && known.length > 0
    ? { kind: "known", milliseconds: Math.max(...known) }
    : UNKNOWN
}

/** 先頭から {@link DONE_FOLD_FROM} 個以上続く済んだ段の数と計。計は全部測れたときだけで、ほかは空。 */
export function doneFoldOf(
  stages: readonly Pick<DiagramStage, "state">[],
  measured: readonly MeasuredTime[],
): OneRowDiagram["doneFold"] {
  const firstOpen = stages.findIndex((stage) => stage.state !== "done")
  const count = firstOpen < 0 ? stages.length : firstOpen
  if (count < DONE_FOLD_FROM) {
    return undefined
  }
  const total = totalOf(measured.slice(0, count))
  return { count, total: total.kind === "known" ? formatMeasured(total) : "" }
}
