import { QueryObserver } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { queryClient } from "../../../src/browser/lib/query-client.ts"
import { rpc } from "../../../src/browser/stores/rpc.ts"
import { isSessionless, useSessionOverview } from "../../../src/browser/stores/session-overview.ts"
import {
  type SessionOverview,
  sessionOverviewOf,
} from "../../../src/shared/session/session-overview.ts"
import type { SessionSlot } from "../../../src/shared/session/session-slot.ts"
import { INITIAL_SESSION_STATE } from "../../../src/shared/session/session-state.ts"
import { fakeSessionOverview, shownProgress } from "../../fixture/session-overview.ts"
import { checkedSessionSlot } from "../../fixture/session-slot.ts"
import { type RpcFetchStub, rpcOutput, stubRpcFetch } from "../rpc-fetch-stub.ts"

const ONE = checkedSessionSlot(1)
const TWO = checkedSessionSlot(2)

let fetchStub: RpcFetchStub | undefined = undefined
let stopWatching: (() => void) | undefined = undefined

afterEach(() => {
  stopWatching?.()
  queryClient.clear()
  fetchStub?.restore()
  window.history.replaceState(null, "", "/")
})

/** プロジェクトの名前（取り直さない読み取り）を描いている画面を開く。名前は宛先の番号ごとに違う。 */
function watchProjectName(): { readonly shown: () => unknown } {
  fetchStub = stubRpcFetch(({ slot }) => rpcOutput(`架空のプロジェクト${slot ?? "（番号なし）"}`))
  const observer = new QueryObserver(queryClient, {
    ...rpc.repository.projectName.queryOptions(),
    staleTime: Number.POSITIVE_INFINITY,
  })
  stopWatching = observer.subscribe(() => {})
  return { shown: () => observer.getCurrentResult().data }
}

function putSlots(...slots: readonly SessionSlot[]): void {
  useSessionOverview
    .getState()
    .putOverviews(
      slots.map((slot) =>
        sessionOverviewOf({ slot, cwd: "/架空の作業ツリー", state: INITIAL_SESSION_STATE }, 0),
      ),
    )
}

const SEEN_KEY = "tsukumo-seen-completion"

function completedAt(slot: number, settledAt: number): SessionOverview {
  return fakeSessionOverview(slot, {
    status: "done",
    progress: shownProgress({ origin: { kind: "settled", startedAt: 0, settledAt } }),
    latestSpeech: "架空のセリフ",
  })
}

async function reloadedSeenCompletions(): Promise<unknown> {
  vi.resetModules()
  const reloaded = await import("../../../src/browser/stores/session-overview.ts")
  return reloaded.useSessionOverview.getState().seenCompletions
}

describe("useSessionOverview の見終わった完了", () => {
  beforeEach(() => {
    sessionStorage.removeItem(SEEN_KEY)
  })

  it("描いている件の完了だけを、番号と終わった時刻だけの形でタブに残し、読み直しても引き継ぐ", async () => {
    const { putOverviews, showSlot } = useSessionOverview.getState()
    putOverviews([completedAt(1, 100), completedAt(2, 200), completedAt(3, 300)])
    expect(sessionStorage.getItem(SEEN_KEY)).toBeNull()

    showSlot(ONE)
    showSlot(TWO)

    expect(useSessionOverview.getState().seenCompletions).toEqual({ 1: 100, 2: 200 })
    expect(sessionStorage.getItem(SEEN_KEY)).toBe('{"1":100,"2":200}')
    expect(await reloadedSeenCompletions()).toEqual({ 1: 100, 2: 200 })
  })

  it.each(["{", '{"1":"架空の文面"}', "[1]"])("壊れた記録 %s は空から始める", async (raw) => {
    sessionStorage.setItem(SEEN_KEY, raw)

    expect(await reloadedSeenCompletions()).toEqual({})
  })
})

describe("useSessionOverview の描いている番号", () => {
  it("別の番号に替わると、番号を載せて `/rpc` の答えを取り直す", async () => {
    useSessionOverview.getState().showSlot(ONE)
    const screen = watchProjectName()
    await vi.waitFor(() => {
      expect(screen.shown()).toBe("架空のプロジェクト1")
    })

    useSessionOverview.getState().showSlot(TWO)

    await vi.waitFor(() => {
      expect(screen.shown()).toBe("架空のプロジェクト2")
    })
  })

  it("最初に決まったとき・同じ番号の繋ぎ直しでは取り直さない", async () => {
    const screen = watchProjectName()
    await vi.waitFor(() => {
      expect(screen.shown()).toBe("架空のプロジェクト（番号なし）")
    })

    useSessionOverview.getState().showSlot(ONE)
    useSessionOverview.getState().showSlot(ONE)

    expect(screen.shown()).toBe("架空のプロジェクト（番号なし）")
    expect(fetchStub?.calls()).toHaveLength(1)
  })

  it("替わった回数は、別の番号に替わったときだけ増える", () => {
    putSlots(ONE, TWO)
    useSessionOverview.getState().showSlot(ONE)
    useSessionOverview.getState().showSlot(ONE)
    expect(useSessionOverview.getState().switchCount).toBe(0)

    useSessionOverview.getState().showSlot(TWO)
    expect(useSessionOverview.getState().switchCount).toBe(1)
  })

  it("描いていた件が閉じたあと、番号を使い回した件に替わったことも数える", () => {
    putSlots(ONE)
    useSessionOverview.getState().showSlot(ONE)

    putSlots()
    expect(useSessionOverview.getState().shown).toEqual({ kind: "gone", slot: ONE })
    putSlots(ONE)
    useSessionOverview.getState().showSlot(ONE)

    expect(useSessionOverview.getState().shown).toEqual({ kind: "drawn", slot: ONE })
    expect(useSessionOverview.getState().switchCount).toBe(1)
  })

  it("描いていた件が戻す途中なら画面を残し、戻っても替わった回数に数えない。戻せなければ閉じた扱いにする", () => {
    const { putRestorations, showSlot } = useSessionOverview.getState()
    putSlots(ONE)
    showSlot(ONE)

    putRestorations([{ slot: ONE, cwd: "/架空の作業ツリー", state: { kind: "restoring" } }])
    putSlots()
    expect(useSessionOverview.getState().shown).toEqual({ kind: "drawn", slot: ONE })
    expect(isSessionless(useSessionOverview.getState())).toBe(false)
    putRestorations([])
    putSlots(ONE)
    showSlot(ONE)
    expect(useSessionOverview.getState().switchCount).toBe(0)

    putRestorations([
      {
        slot: ONE,
        cwd: "/架空の作業ツリー",
        state: { kind: "failed", reason: "record-missing" },
      },
    ])
    putSlots()
    expect(useSessionOverview.getState().shown).toEqual({ kind: "gone", slot: ONE })
    expect(isSessionless(useSessionOverview.getState())).toBe(true)
  })

  it("ほかの画面を開いたまま替えると会話の画面へ戻し、最初に決まったときは戻さない", () => {
    window.history.replaceState(null, "", "/#/token")
    useSessionOverview.getState().showSlot(ONE)
    expect(window.location.hash).toBe("#/token")

    useSessionOverview.getState().showSlot(TWO)
    expect(window.location.hash).not.toBe("#/token")
  })
})
