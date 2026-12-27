// 区間のフェーズの詳細の材料。フェーズごとの所要の字と、そのフェーズで始まった手順の群を引けるようにする。

import type { WorkStripSegment } from "../../../../../../../shared/session/work-segment.ts"
import { phaseDurationTextOf } from "../../../../../../domain/phase-duration-text.ts"
import type { CurrentWorkStepGroup } from "../../../../../../features/current-work/current-work-step.ts"
import type { PhaseRecap } from "../../../domain/phase-recap.ts"

/** フェーズ1つ。`groups` の小見出しは、フェーズの名前を詳細の頭が持つので外してある。 */
export type StepsPhaseRow = {
  readonly phaseIndex: number
  /** 「1分40秒」「20秒〜」。まだのフェーズ・飛ばしたフェーズ・測れなかったときは空。 */
  readonly duration: string
  readonly groups: readonly CurrentWorkStepGroup[]
}

const UNKNOWN = { kind: "unknown" } as const satisfies PhaseRecap["duration"]

const NO_HEADING = { kind: "none" } as const satisfies CurrentWorkStepGroup["heading"]

/** 並列のフェーズをまたぐ群は、先頭のフェーズにだけ付ける。所要は `recaps` から引き、引けなければ不明。 */
export function stepsPhaseRowsOf(
  segments: readonly WorkStripSegment[],
  recaps: ReadonlyMap<string, PhaseRecap>,
  groups: readonly CurrentWorkStepGroup[],
): readonly StepsPhaseRow[] {
  const phases = segments.flatMap((segment) => segment.phases)
  const ownerOf = (group: CurrentWorkStepGroup): number | undefined => {
    const { heading } = group
    return heading.kind === "none"
      ? undefined
      : phases.find((phase) => heading.phaseIndexes.includes(phase.index))?.index
  }
  return phases.map((phase) => ({
    phaseIndex: phase.index,
    duration: phaseDurationTextOf({
      state: phase.state,
      skipped: phase.skipped,
      duration: recaps.get(phase.recapKey)?.duration ?? UNKNOWN,
    }),
    groups: groups
      .filter((group) => ownerOf(group) === phase.index)
      .map((group) => ({ ...group, heading: NO_HEADING })),
  }))
}
