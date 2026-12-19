import { act, render } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { GridRoomDigestRelay } from "../../../../../../../src/browser/components/page/conversation/components/work-strip/work-strip.tsx"
import {
  GRID_DIGEST_REQUEST_MESSAGE_KIND,
  GRID_ROOM_DIGEST_MESSAGE_KIND,
  gridDigestRequestOriginOf,
  type GridRoomDigest,
} from "../../../../../../../src/browser/lib/grid-key.ts"
import { useGridOrigin } from "../../../../../../../src/browser/stores/grid-origin.ts"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import { characterChangedEvent } from "../../../../../../fixture/character.ts"
import { foldTimed, plan, START, workRequest } from "../../../../../../fixture/work-strip.ts"
import { embedInGrid } from "../../../../../grid-parent.ts"
import { putSession, putState } from "../../../../../session-store.ts"

const GRID_ORIGIN = "http://127.0.0.1:7400"

function speech(text: string): SessionEvent {
  return { kind: "speech", text, expression: "default" }
}

const WORKING_EVENTS = [
  [characterChangedEvent({ face: "/character/fictional/face.png" }), START],
  [workRequest, START],
  [plan, START + 1_000],
  [speech("架空のセリフ"), START + 2_000],
] as const satisfies readonly (readonly [SessionEvent, number])[]

const WORKING = foldTimed(WORKING_EVENTS)

const WORKING_DIGEST = {
  speaker: "架空の精霊",
  faceUrl: "http://127.0.0.1/character/fictional/face.png",
  progress: {
    kind: "shown",
    segments: ["current", "upcoming"],
    position: "1/2",
    headLabel: "架空のフェーズA",
    elapsed: "経過 5秒",
  },
  latestSpeech: "架空のセリフ",
} as const satisfies GridRoomDigest

function envelope(digest: GridRoomDigest): unknown {
  return { kind: GRID_ROOM_DIGEST_MESSAGE_KIND, digest }
}

function embedAt(now: number): ReturnType<typeof embedInGrid> {
  vi.spyOn(Temporal.Now, "instant").mockReturnValue(Temporal.Instant.fromEpochMilliseconds(now))
  return embedInGrid()
}

function requestFrom(grid: ReturnType<typeof embedInGrid>): void {
  const origin = gridDigestRequestOriginOf({
    source: grid.parent,
    origin: GRID_ORIGIN,
    data: { kind: GRID_DIGEST_REQUEST_MESSAGE_KIND },
  })
  if (origin === "none") {
    throw new Error("要求を受けなかった")
  }
  act(() => {
    useGridOrigin.getState().receiveRequest(origin)
  })
}

describe("GridRoomDigestRelay", () => {
  it("要求が来るまでは送らず、来たら名乗ったオリジンへ帯と同じ字の様子を1回送る", () => {
    const grid = embedAt(START + 5_000)
    putSession(WORKING)
    render(<GridRoomDigestRelay />)

    expect(grid.received()).toEqual([])

    requestFrom(grid)

    expect(grid.received()).toEqual([envelope(WORKING_DIGEST)])
    expect(grid.targetOrigins()).toEqual([GRID_ORIGIN])
  })

  it("様子が同じなら送り直さず、要求がもう一度来るか様子が変わったときだけ送る", () => {
    const grid = embedAt(START + 5_000)
    putSession(WORKING)
    render(<GridRoomDigestRelay />)
    requestFrom(grid)

    act(() => {
      putState(foldTimed(WORKING_EVENTS))
    })
    expect(grid.received()).toHaveLength(1)

    requestFrom(grid)
    expect(grid.received()).toHaveLength(2)

    act(() => {
      putState(foldTimed([...WORKING_EVENTS, [speech("架空の次のセリフ"), START + 3_000]]))
    })
    expect(grid.received()).toEqual([
      envelope(WORKING_DIGEST),
      envelope(WORKING_DIGEST),
      envelope({ ...WORKING_DIGEST, latestSpeech: "架空の次のセリフ" }),
    ])
  })

  it("最初の hello が届くまでは、要求が来ていても送らない", () => {
    const grid = embedAt(START + 5_000)
    render(<GridRoomDigestRelay />)
    requestFrom(grid)

    expect(grid.received()).toEqual([])

    putSession(WORKING)

    expect(grid.received()).toEqual([envelope(WORKING_DIGEST)])
  })

  it("雑談モードの部屋は、話し手とセリフだけで進行を送らない", () => {
    const grid = embedAt(START + 5_000)
    putSession({ ...WORKING, chatMode: true })
    render(<GridRoomDigestRelay />)
    requestFrom(grid)

    expect(grid.received()).toEqual([envelope({ ...WORKING_DIGEST, progress: { kind: "none" } })])
  })
})
