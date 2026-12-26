// 「手順」の面の1段の図の形を組む。上段の段はピルの区間と同じ並びで、下段の帯の群は段の位置と幅を持つ。

import type { ModelEffortSupport } from "../../../../../../../shared/session/session-event-setting.ts"
import type { DelegatedRange } from "../../../../../../../shared/session/work-plan.ts"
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
import type { TurnStep } from "../../../../../../domain/turn-step.ts"
import type { PhaseRecap } from "../../../domain/phase-recap.ts"
import { type AgentBandGroup, bandGroupsOf } from "./band-group.ts"
import { workflowMainStepsOf } from "./workflow-main-step.ts"

/** 1段の図。`stages` はピルの区間と同じ並びで、`phaseIds` で引けない群の段を後ろに足す。`groups` は段の左から右の順で、範囲はどの2つも重ならない。 */
export type OneRowDiagram = {
  readonly stages: readonly DiagramStage[]
  /** 先頭から `count` 個の済んだ段を線だけにする印。`total` は全部の所要を測れたときの計で、測れなければ空。 */
  readonly doneFold?: { readonly count: number; readonly total: string }
  readonly groups: readonly BandGroup[]
}

/** 段1つ。`key` は区間の `key`（引けない群の段は群の鍵）。`duration` は「1分40秒」「20秒〜」で、測れない段とこれからの段は空。 */
export type DiagramStage = {
  readonly key: string
  readonly name: string
  readonly state: WorkSegmentState
  readonly duration: string
}

/** 委譲の範囲の外でメインが受け持つ段の連なり。`steps` はその段で始まったメインの手順（古い順）で、0件なら押せない。 */
export type MainBandGroup = {
  readonly kind: "main"
  readonly first: number
  readonly span: number
  readonly steps: readonly TurnStep[]
}

export type BandGroup = AgentBandGroup | MainBandGroup

/**
 * 図の材料。`segments` はピルと同じ引数の `workSegmentsOf` の区間、`recaps` は段の所要の元。
 * `finished` は済んだ段を畳まない印。`main` はメインのワークプランで描く図だけが渡す、委譲の範囲と依頼の手順。
 * `unfolded` は「ほか n 件」を開いた群の鍵。
 */
type OneRowDiagramInput = {
  readonly run: WorkflowRun
  readonly segments: readonly WorkStripSegment[]
  readonly recaps: ReadonlyMap<string, PhaseRecap>
  readonly phaseIds: readonly string[]
  readonly finished: boolean
  readonly main?: { readonly range: DelegatedRange; readonly steps: readonly TurnStep[] }
  readonly unfolded: readonly string[]
  readonly models: readonly ModelEffortSupport[]
}

/** 作業中にこの数以上の済んだ段が先頭から続いたら、線だけにする。 */
const DONE_FOLD_FROM = 4

const STAGE_NAME_SEPARATOR = "・"

const UNKNOWN = { kind: "unknown" } as const satisfies MeasuredTime

/**
 * 1段の図を組む。段はフェーズを持つ区間で、平らなフェーズの位置から段の位置を引く表を1つ作り、エージェントの置き場・範囲の内外・メインの手順の帰属をどれもこの表で引く。
 * 「メイン」の群は、`main` を渡されたときだけ、範囲にフェーズが入らずどのエージェントの群も受け持たない計画の段の連なりごとに1つ置く。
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
  const mainGroups = input.main === undefined ? [] : mainGroupsOf(planned, groups, input.main)
  const doneFold = input.finished ? undefined : doneFoldOf(plannedStages, measured)
  return {
    stages: [...plannedStages, ...appended.map((stage) => ({ ...stage, duration: "" }))],
    ...(doneFold === undefined ? {} : { doneFold }),
    groups: [...groups, ...mainGroups].toSorted((left, right) => left.first - right.first),
  }
}

/** 段の所要。1フェーズの段はそのフェーズの所要、並列の段はメンバー全部が測れたときの最大で、1つでも測れなければ不明。 */
function stageMeasuredOf(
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

function doneFoldOf(
  stages: readonly DiagramStage[],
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

function mainGroupsOf(
  planned: readonly WorkStripSegment[],
  agentGroups: readonly AgentBandGroup[],
  main: NonNullable<OneRowDiagramInput["main"]>,
): readonly MainBandGroup[] {
  const { range } = main
  if (range.kind === "none") {
    return []
  }
  const inRange = (index: number): boolean =>
    index >= range.first && (range.kind === "pending" || index < range.first + range.count)
  const covered = (position: number): boolean =>
    agentGroups.some((group) => position >= group.first && position < group.first + group.span)
  const free = planned.map(
    (segment, position) =>
      !covered(position) && !segment.phases.some((phase) => inRange(phase.index)),
  )
  return free
    .reduce<readonly { readonly first: number; readonly span: number }[]>(
      (runs, isFree, position) => {
        if (!isFree) {
          return runs
        }
        const last = runs.at(-1)
        return last !== undefined && last.first + last.span === position
          ? [...runs.slice(0, -1), { first: last.first, span: last.span + 1 }]
          : [...runs, { first: position, span: 1 }]
      },
      [],
    )
    .map(({ first, span }): MainBandGroup => ({
      kind: "main",
      first,
      span,
      steps: workflowMainStepsOf(
        main.steps,
        planned
          .slice(first, first + span)
          .flatMap((segment) => segment.phases.map((phase) => phase.index)),
      ),
    }))
}
