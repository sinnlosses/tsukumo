// tsukumo-grid の一覧の行の様子を、帯の model・キャラクター・最新のセリフから畳む。

import type { CharacterInfo } from "../../../../../../../shared/character-pack/character.ts"
import type { GridRoomDigest, GridRoomProgress } from "../../../../../../lib/grid-key.ts"
import type { WorkSegmentState, WorkStripPosition } from "../../../domain/work-segment.ts"
import type { WorkStripModel } from "../hooks/use-work-strip.ts"
import { remainingEstimateTextOf } from "./remaining-estimate.ts"

/** `segments`・`position` は帯の下線の区間の状態と位置、`roomOrigin` は顔の URL を絶対にする部屋のオリジン。 */
type GridRoomDigestInput = {
  readonly strip: WorkStripModel
  readonly segments: readonly WorkSegmentState[]
  readonly position: WorkStripPosition
  readonly character: CharacterInfo
  readonly latestSpeech?: string
  readonly chatMode: boolean
  readonly roomOrigin: string
}

const NO_PROGRESS = { kind: "none" } as const satisfies GridRoomProgress

export function gridRoomDigestOf(input: GridRoomDigestInput): GridRoomDigest {
  const { character, latestSpeech } = input
  return {
    speaker: character.name,
    ...(character.face === undefined
      ? {}
      : { faceUrl: new URL(character.face, input.roomOrigin).href }),
    progress: progressOf(input),
    ...(latestSpeech === undefined ? {} : { latestSpeech }),
  }
}

function progressOf(input: GridRoomDigestInput): GridRoomProgress {
  const { strip, position } = input
  if (strip.kind === "none" || input.chatMode) {
    return NO_PROGRESS
  }
  return {
    kind: "shown",
    segments: input.segments,
    ...(position.kind === "shown" ? { position: position.text } : {}),
    headLabel: strip.headLabel,
    elapsed: strip.steps.elapsedLabel,
    ...(strip.estimate.kind === "shown"
      ? { estimate: remainingEstimateTextOf(strip.estimate) }
      : {}),
  }
}
