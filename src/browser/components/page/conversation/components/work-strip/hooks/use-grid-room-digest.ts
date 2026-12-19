// 格子が名乗ったオリジンへ、一覧の行の様子を要求のたびに1回、あとは変わったときだけ送る。
// 時間の字が動くのは `useWorkStrip` の1秒の刻みのときだけなので、送るのも毎秒1回までに収まる。

import { useRef } from "react"
import { isDeepEqual } from "remeda"

import { turnSpeeches } from "../../../../../../../shared/session/turn-speech.ts"
import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"
import {
  type GridOrigin,
  type GridRoomDigest,
  toNamedGrid,
} from "../../../../../../lib/grid-key.ts"
import type { NamedGridOrigin } from "../../../../../../stores/grid-origin.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { gridRoomDigestOf } from "../domain/grid-room-digest.ts"
import { useWorkStripSource } from "./use-work-strip-source.ts"
import { useWorkStrip } from "./use-work-strip.ts"

type SentDigest = {
  readonly origin: GridOrigin
  readonly requests: number
  readonly digest: GridRoomDigest
}

export function useGridRoomDigest(
  named: Extract<NamedGridOrigin, { readonly kind: "named" }>,
): void {
  const strip = useWorkStrip()
  const source = useWorkStripSource()
  const character = useSession((session) => session.state.character)
  const chatMode = useSession((session) => session.state.chatMode)
  const awaitingHello = useSession((session) => session.generation === 0)
  const latestSpeech = useSession(
    (session) =>
      session.state.speeches.at(-1)?.text ??
      turnSpeeches(session.state.records)
        .findLast((turn) => turn.speeches.length > 0)
        ?.speeches.at(-1)?.text,
  )
  const sent = useRef<SentDigest | undefined>(undefined)

  const digest =
    awaitingHello || character === undefined
      ? undefined
      : gridRoomDigestOf({
          strip,
          segments: source.kind === "shown" ? source.segments.map((segment) => segment.state) : [],
          position: source.kind === "shown" ? source.position : { kind: "none" },
          character,
          ...(latestSpeech === undefined ? {} : { latestSpeech }),
          chatMode,
          roomOrigin: location.origin,
        })

  useExternalSync(() => {
    if (digest === undefined) {
      return
    }
    const next = { origin: named.origin, requests: named.requests, digest }
    if (sent.current !== undefined && isDeepEqual(sent.current, next)) {
      return
    }
    sent.current = next
    toNamedGrid(named.origin, digest)
  }, [digest, named])
}
