import { act } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import {
  followNewestTurn,
  settleTravel,
  travelToNewest,
  travelToTurn,
  type TurnTravel,
  useTurnTravel,
} from "../../../../../../src/browser/components/page/conversation/stores/turn-travel.ts"
import { useSessionOverview } from "../../../../../../src/browser/stores/session-overview.ts"
import { useSession } from "../../../../../../src/browser/stores/session.ts"
import type { SessionRecord } from "../../../../../../src/shared/session/session-record.ts"
import { sessionSlotSchema } from "../../../../../../src/shared/session/session-slot.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../src/shared/session/session-state.ts"
import { asideRecord, detailRecord, requestRecord } from "../../../../../fixture/session-record.ts"
import { putSession } from "../../../../session-store.ts"

afterEach(() => {
  window.location.hash = ""
})

const TWO_TURNS = [
  requestRecord({ turnId: 0, text: "架空の依頼0" }),
  detailRecord("架空のレポート0"),
  requestRecord({ turnId: 1, text: "架空の依頼1" }),
  detailRecord("架空のレポート1"),
] as const satisfies readonly SessionRecord[]

function travel(): TurnTravel {
  return useTurnTravel.getState().travel
}

function putTurns(): void {
  putSession({ ...INITIAL_SESSION_STATE, records: TWO_TURNS })
}

function addRecords(records: readonly SessionRecord[]): void {
  act(() => {
    useSession.setState(({ state }) => ({
      state: { ...state, records: [...state.records, ...records] },
    }))
  })
}

/** happy-dom は `hashchange` を次のタスクで出すので、ここで届ける。 */
function writeHashFromOutside(hash: string): void {
  window.location.hash = hash
  window.dispatchEvent(new Event("hashchange"))
}

describe("やり取りを選んで移る", () => {
  it("会話の画面のそのやり取りを hash に書き、同じやり取りをもう一度選んでも要求になる", () => {
    putTurns()
    window.location.hash = "#character"

    travelToTurn(0, { folded: "open", focus: "stay" })
    expect(window.location.hash).toBe("#?turn=0")
    settleTravel()
    expect(travel()).toEqual({ kind: "none" })

    travelToTurn(0, { folded: "open", focus: "stay" })
    expect(travel()).toEqual({ kind: "turn", turnId: 0, folded: "open", focus: "stay" })
  })

  it("最新のやり取りを選ぶと、hash の turn を外してそのやり取りへ移る", () => {
    putTurns()
    travelToTurn(0, { folded: "keep", focus: "turn" })

    travelToTurn(1, { folded: "keep", focus: "turn" })

    expect(window.location.hash).toBe("")
    expect(travel()).toEqual({ kind: "turn", turnId: 1, folded: "keep", focus: "turn" })
  })

  it("最新へ移ると turn を外す。turn を外すだけなら、果たしていない要求は残る", () => {
    putTurns()
    travelToTurn(0, { folded: "open", focus: "stay" })
    followNewestTurn()
    expect(window.location.hash).toBe("")
    expect(travel()).toMatchObject({ kind: "turn", turnId: 0 })

    travelToNewest()
    expect(travel()).toEqual({ kind: "newest" })
  })
})

describe("外からの hash の書き換え", () => {
  it("書いた値と違うときだけ、開いて移る要求か、最新へ移る要求を作る", () => {
    putTurns()
    travelToTurn(0, { folded: "keep", focus: "turn" })
    settleTravel()
    window.dispatchEvent(new Event("hashchange"))
    expect(travel()).toEqual({ kind: "none" })

    writeHashFromOutside("#?turn=1")
    expect(travel()).toEqual({ kind: "turn", turnId: 1, folded: "open", focus: "stay" })
    settleTravel()

    writeHashFromOutside("#character?turn=1")
    expect(travel()).toEqual({ kind: "none" })

    writeHashFromOutside("")
    expect(travel()).toEqual({ kind: "newest" })
  })
})

describe("この画面からの送信", () => {
  it("送ったら依頼の始まりを待ち、次に届いた記録が補足なら待つのをやめる", () => {
    putTurns()
    act(() => {
      useSession.setState({ lastSentAt: 1 })
    })
    expect(travel()).toEqual({ kind: "sent" })

    addRecords([asideRecord()])
    expect(travel()).toEqual({ kind: "none" })
  })

  it("新しい依頼が届いても、移り終えるまで待つ", () => {
    putTurns()
    act(() => {
      useSession.setState({ lastSentAt: 1 })
    })

    addRecords([requestRecord({ turnId: 2, text: "架空の依頼2" })])

    expect(travel()).toEqual({ kind: "sent" })
  })

  it("答え待ちに答えた送信は、依頼とみなさない", () => {
    putSession({
      ...INITIAL_SESSION_STATE,
      records: TWO_TURNS,
      pending: [{ kind: "permission", id: "fake-ask", toolName: "Bash", input: {}, askedAt: 0 }],
    })

    act(() => {
      useSession.setState({ lastSentAt: 1 })
    })

    expect(travel()).toEqual({ kind: "none" })
  })
})

it("描いているセッションが替わったら、要求を捨てる", () => {
  putTurns()
  const [first, second] = [1, 2].map((slot) => sessionSlotSchema.parse(slot))
  if (first === undefined || second === undefined) {
    throw new Error("番号が作れない")
  }
  useSessionOverview.getState().showSlot(first)
  travelToTurn(0, { folded: "open", focus: "stay" })

  useSessionOverview.getState().showSlot(second)

  expect(travel()).toEqual({ kind: "none" })
  window.dispatchEvent(new Event("hashchange"))
  expect(travel()).toEqual({ kind: "none" })
})
