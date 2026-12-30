import { act } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { LATEST_VIEWED_SPEECH } from "../../../../../../src/browser/components/page/conversation/domain/pinned-speech.ts"
import { useFoldedTurns } from "../../../../../../src/browser/components/page/conversation/stores/folded-turn.ts"
import { useOpenedTurns } from "../../../../../../src/browser/components/page/conversation/stores/opened-turn.ts"
import {
  followNewestTurn,
  travelToNewest,
  travelToTurn,
} from "../../../../../../src/browser/components/page/conversation/stores/turn-travel.ts"
import { useViewedSpeech } from "../../../../../../src/browser/components/page/conversation/stores/viewed-speech.ts"
import { useInquiryJump } from "../../../../../../src/browser/stores/inquiry-jump.ts"
import { useSession } from "../../../../../../src/browser/stores/session.ts"
import type { SessionRecord } from "../../../../../../src/shared/session/session-record.ts"
import {
  reactionRecord,
  requestRecord,
  speechRecord,
} from "../../../../../fixture/session-record.ts"
import { advanceState, putSession, stateWith } from "../../../../session-store.ts"

function stateWithRecords(...records: SessionRecord[]) {
  return stateWith({ records })
}

const BASE = [
  requestRecord({ text: "古い依頼", turnId: 0 }),
  speechRecord({ text: "古いセリフ" }),
  requestRecord({ text: "新しい依頼", turnId: 1 }),
  speechRecord({ text: "1件目" }),
]

function pinnedTurnIndex(): readonly [number, number] | undefined {
  const { viewed } = useViewedSpeech.getState()
  return viewed.kind === "pinned" ? [viewed.turnId, viewed.index] : undefined
}

describe("useViewedSpeech", () => {
  beforeEach(() => {
    window.location.hash = ""
    putSession(stateWithRecords(...BASE))
    act(() => {
      useViewedSpeech.setState({ viewed: LATEST_VIEWED_SPEECH })
    })
  })

  afterEach(() => {
    window.location.hash = ""
  })

  it("toggle で留まり、同じ行をもう一度押すと最新へ戻る", () => {
    act(() => useViewedSpeech.getState().toggle(0, 0))
    expect(pinnedTurnIndex()).toEqual([0, 0])

    act(() => useViewedSpeech.getState().toggle(0, 0))
    expect(useViewedSpeech.getState().viewed).toBe(LATEST_VIEWED_SPEECH)
  })

  it("いちばん新しいやり取りに speech か reaction が届くと最新へ戻る", () => {
    act(() => useViewedSpeech.getState().toggle(0, 0))
    act(() => advanceState(stateWithRecords(...BASE, reactionRecord({ text: "反応" }))))

    expect(useViewedSpeech.getState().viewed).toBe(LATEST_VIEWED_SPEECH)
  })

  it("やり取りへの移動と下端への移動で解ける", () => {
    act(() => useViewedSpeech.getState().toggle(0, 0))
    act(() => travelToTurn(0, { folded: "open", focus: "stay" }))
    expect(useViewedSpeech.getState().viewed).toBe(LATEST_VIEWED_SPEECH)

    act(() => useViewedSpeech.getState().toggle(0, 0))
    act(() => travelToNewest())
    expect(useViewedSpeech.getState().viewed).toBe(LATEST_VIEWED_SPEECH)
  })

  it("お伺いまで送ると解ける", () => {
    act(() => useViewedSpeech.getState().toggle(0, 0))

    act(() => useInquiryJump.getState().requestJump({ focus: false }))

    expect(useViewedSpeech.getState().viewed).toBe(LATEST_VIEWED_SPEECH)
  })

  it("留めた行のやり取りが畳まれると解け、ほかのやり取りの開閉では解けない", () => {
    const { generation } = useSession.getState()
    act(() => useViewedSpeech.getState().toggle(0, 0))

    act(() => useOpenedTurns.getState().toggle(generation, 1))
    expect(pinnedTurnIndex()).toEqual([0, 0])

    act(() => useFoldedTurns.getState().fold(generation, [0]))
    expect(useViewedSpeech.getState().viewed).toBe(LATEST_VIEWED_SPEECH)
  })

  it("hash の `turn` が替わるだけでは解けない", () => {
    act(() => useViewedSpeech.getState().toggle(0, 0))

    act(() => followNewestTurn())

    expect(pinnedTurnIndex()).toEqual([0, 0])
  })
})
