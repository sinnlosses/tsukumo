// レーンの並びの下に置く「メインの工程」の1行。メインの工程表の行の名前・状態・手元だけを読む。

import type { WorkStripSegment } from "../../../../../../../shared/session/work-segment.ts"
import { LANE_STATUS_LOOK, type LaneView } from "../../../../../../domain/lane-view.ts"
import type { MainHand } from "./process-sheet-hand.ts"
import { type ProcessSheet, hasFailedStep, type StageState } from "./process-sheet.ts"

/** 項1つ。`key` は工程表の行の鍵。`lanes` はレーンに分かれたフェーズの「決着 n」。`hand` のある項は押せて、`open` のあいだ行の下に手元を出す。 */
export type MainLineStage = {
  readonly key: string
  readonly name: string
  readonly state: StageState
  readonly settled: string
  readonly hand?: MainHand
  readonly open: boolean
}

/** `loose` はどの項にも付かない手順。 */
export type MainLine = {
  readonly stages: readonly MainLineStage[]
  readonly loose?: ProcessSheet["loose"]
}

const NAME_SEPARATOR = "・"

/**
 * `segments` は `sheet` の元の区間、`phaseIds` はメインのワークプランのフェーズの id で、レーンのフェーズはタスク ID を持つ。
 * `openKey` は利用者が開いた項、`landsOnFailure` は失敗した手順のある項を開くか。
 */
export function mainLineOf(input: {
  readonly sheet: ProcessSheet
  readonly segments: readonly WorkStripSegment[]
  readonly phaseIds: readonly string[]
  readonly views: readonly LaneView[]
  readonly openKey?: string
  readonly landsOnFailure: boolean
}): MainLine {
  const { sheet, segments } = input
  const own = input.views.filter((view) => view.origin === undefined)
  const landedKey = input.landsOnFailure
    ? sheet.stages.find((stage) => mainHandOfStage(stage)?.groups.some(hasFailedStep))?.key
    : undefined
  const openKey = input.openKey ?? landedKey
  return {
    stages: sheet.stages.map((stage, position): MainLineStage => {
      const hand = mainHandOfStage(stage)
      return {
        key: stage.key,
        ...laneNameOf(stage.name, segments[position], input.phaseIds, own),
        state: stage.state,
        ...(hand === undefined ? {} : { hand }),
        open: hand !== undefined && stage.key === openKey,
      }
    }),
    ...(sheet.loose === undefined ? {} : { loose: sheet.loose }),
  }
}

function mainHandOfStage(stage: ProcessSheet["stages"][number]): MainHand | undefined {
  const hand = stage.body?.hand
  return hand?.kind === "main" ? hand : undefined
}

/** レーンに分かれたフェーズは名前の代わりに本数を言い、並ぶレーンでないフェーズの名前を続ける。 */
function laneNameOf(
  stageName: string,
  segment: WorkStripSegment | undefined,
  phaseIds: readonly string[],
  views: readonly LaneView[],
): Pick<MainLineStage, "name" | "settled"> {
  const members = (segment?.phases ?? []).map((phase) => ({
    name: phase.name,
    lanes: views.filter((view) => view.lane.taskId === phaseIds[phase.index]),
  }))
  const lanes = members.flatMap((member) => member.lanes)
  if (lanes.length === 0) {
    return { name: stageName, settled: "" }
  }
  const settled = lanes.filter((view) => LANE_STATUS_LOOK[view.status].settled).length
  return {
    name: [
      `レーン ${String(lanes.length)}本`,
      ...members.filter((member) => member.lanes.length === 0).map((member) => member.name),
    ].join(NAME_SEPARATOR),
    settled: `決着 ${String(settled)}`,
  }
}
