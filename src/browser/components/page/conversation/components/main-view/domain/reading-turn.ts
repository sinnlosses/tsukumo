// 並んだやり取りのうち、読んでいる1件を位置から決める。

import type { PaperStage } from "./position-move.ts"
import type { ReaderPlace } from "./reader-place.ts"

/** 合わせる線の下、ここまでに依頼の上端が来たやり取りは読み始めたとみなす（px）。 */
const READING_GAP_PX = 12

type MeasuredTurn = {
  readonly turnId: number
  /** 合わせる線から依頼の上端までの距離（`headGapOf`）。 */
  readonly headGapPx: number
}

/** @param input `turns` は古い順。`chosenTurnId` は利用者が選んだか、頭へ合わせた1件 */
export function readingTurnIdOf(input: {
  readonly turns: readonly MeasuredTurn[]
  readonly chosenTurnId?: number
  readonly stage: PaperStage
  readonly reader: ReaderPlace["kind"]
}): number | undefined {
  const { turns, chosenTurnId, stage, reader } = input
  if (turns.some(({ turnId }) => turnId === chosenTurnId)) {
    return chosenTurnId
  }
  if ((stage === "following" || stage === "asking") && reader === "tail") {
    return turns.at(-1)?.turnId
  }
  return (turns.findLast(({ headGapPx }) => headGapPx <= READING_GAP_PX) ?? turns[0])?.turnId
}
