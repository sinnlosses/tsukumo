// ハブの一覧の行の様子を、帯の model・キャラクター・最新のセリフから畳む。

import { isAccentColor } from "../../../../../../../shared/character-pack/character-definition.ts"
import {
  type CharacterInfo,
  effectiveAccent,
} from "../../../../../../../shared/character-pack/character.ts"
import { remainingEstimateTextOf } from "../../../../../../../shared/session/remaining-estimate.ts"
import type { WorkStripOverview } from "../../../../../../../shared/session/work-strip-overview.ts"
import type { GridRoomDigest, GridRoomProgress } from "../../../../../../lib/grid-key.ts"

/** `overview` は帯の概況、`elapsedLabel` は帯が出している経過の字、`roomOrigin` は顔の URL を絶対にする部屋のオリジン。 */
type GridRoomDigestInput = {
  readonly overview: WorkStripOverview
  readonly elapsedLabel: string
  readonly character: CharacterInfo
  readonly latestSpeech?: string
  readonly chatMode: boolean
  readonly roomOrigin: string
}

const NO_PROGRESS = { kind: "none" } as const satisfies GridRoomProgress

export function gridRoomDigestOf(input: GridRoomDigestInput): GridRoomDigest {
  const { character, latestSpeech } = input
  const accent = effectiveAccent(character, input.chatMode)
  return {
    speaker: character.name,
    ...(character.face === undefined
      ? {}
      : { faceUrl: new URL(character.face, input.roomOrigin).href }),
    ...(accent !== undefined && isAccentColor(accent) ? { accent } : {}),
    progress: progressOf(input),
    ...(latestSpeech === undefined ? {} : { latestSpeech }),
  }
}

function progressOf(input: GridRoomDigestInput): GridRoomProgress {
  const { overview } = input
  if (overview.kind === "hidden" || input.chatMode) {
    return NO_PROGRESS
  }
  const { position, estimate } = overview
  return {
    kind: "shown",
    segments: overview.segments.map((segment) => segment.state),
    ...(position.kind === "shown" ? { position: position.text } : {}),
    headLabel: overview.status.heading,
    elapsed: input.elapsedLabel,
    ...(estimate.kind === "shown" ? { estimate: remainingEstimateTextOf(estimate) } : {}),
  }
}
