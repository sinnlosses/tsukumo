import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { useSessionSelection } from "../../../../src/browser/features/session-switcher/use-session-selection.ts"
import { queryClientWrapper } from "../../query-client.tsx"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../rpc-fetch-stub.ts"
import { sessionSwitcherRow } from "../../session-switcher-row.ts"

let fetchStub: RpcFetchStub | undefined = undefined

beforeEach(() => {
  fetchStub = stubRpcFetch(() => rpcOutput({ kind: "known", requestCount: 1 }))
})

afterEach(() => {
  cleanup()
  fetchStub?.restore()
  fetchStub = undefined
})

const NOW = sessionSwitcherRow("fa000000-0000", { current: true })
const BUSY = sessionSwitcherRow("7b000000-0000", { occupiedElsewhere: true })
const OTHER = sessionSwitcherRow("c3000000-0000")
const LAST = sessionSwitcherRow("d4000000-0000")

describe("useSessionSelection", () => {
  it("使用中の行は選べない", () => {
    const { result } = renderHook(() => useSessionSelection([NOW, BUSY, OTHER], OTHER.sessionId), {
      wrapper: queryClientWrapper(),
    })

    act(() => {
      result.current.select(BUSY.sessionId)
    })

    expect(result.current.selected?.sessionId).toBe(OTHER.sessionId)
  })

  it("move は使用中の行を飛ばす", () => {
    const { result } = renderHook(
      () => useSessionSelection([NOW, OTHER, BUSY, LAST], OTHER.sessionId),
      { wrapper: queryClientWrapper() },
    )

    act(() => {
      result.current.move(1)
    })

    expect(result.current.selected?.sessionId).toBe(LAST.sessionId)
  })

  it("選んでいた行が後から使用中になったら、いまの行でなく別の行へ落ちる", () => {
    const { result, rerender } = renderHook(
      ({ rows }) => useSessionSelection(rows, OTHER.sessionId),
      { initialProps: { rows: [NOW, OTHER, LAST] }, wrapper: queryClientWrapper() },
    )
    expect(result.current.selected?.sessionId).toBe(OTHER.sessionId)

    rerender({ rows: [NOW, { ...OTHER, occupiedElsewhere: true }, LAST] })

    expect(result.current.selected?.sessionId).toBe(LAST.sessionId)
  })
})
