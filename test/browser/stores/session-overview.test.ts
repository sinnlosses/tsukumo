import { QueryObserver } from "@tanstack/react-query"
import { afterEach, describe, expect, it, vi } from "vitest"

import { queryClient } from "../../../src/browser/lib/query-client.ts"
import { rpc } from "../../../src/browser/stores/rpc.ts"
import { useSessionOverview } from "../../../src/browser/stores/session-overview.ts"
import { checkedSessionSlot } from "../../fixture/session-slot.ts"
import { type RpcFetchStub, rpcOutput, stubRpcFetch } from "../rpc-fetch-stub.ts"

let fetchStub: RpcFetchStub | undefined = undefined
let stopWatching: (() => void) | undefined = undefined

afterEach(() => {
  stopWatching?.()
  queryClient.clear()
  fetchStub?.restore()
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

describe("useSessionOverview の描いている番号", () => {
  it("別の番号に替わると、番号を載せて `/rpc` の答えを取り直す", async () => {
    useSessionOverview.getState().showSlot(checkedSessionSlot(1))
    const screen = watchProjectName()
    await vi.waitFor(() => {
      expect(screen.shown()).toBe("架空のプロジェクト1")
    })

    useSessionOverview.getState().showSlot(checkedSessionSlot(2))

    await vi.waitFor(() => {
      expect(screen.shown()).toBe("架空のプロジェクト2")
    })
  })

  it("最初に決まったとき・同じ番号の繋ぎ直しでは取り直さない", async () => {
    const screen = watchProjectName()
    await vi.waitFor(() => {
      expect(screen.shown()).toBe("架空のプロジェクト（番号なし）")
    })

    useSessionOverview.getState().showSlot(checkedSessionSlot(1))
    useSessionOverview.getState().showSlot(checkedSessionSlot(1))

    expect(screen.shown()).toBe("架空のプロジェクト（番号なし）")
    expect(fetchStub?.calls()).toHaveLength(1)
  })
})
