import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { UsageCard } from "../../../../../../src/browser/components/frame/sidebar/components/usage-card.tsx"
import { useNavDrawer } from "../../../../../../src/browser/stores/nav-drawer.ts"
import { readyContextUsage } from "../../../../../fixture/context-usage.ts"
import { readyPlanUsage } from "../../../../../fixture/plan-usage.ts"
import { createTestQueryClient } from "../../../../query-client.tsx"
import {
  rpcOutput,
  stubRpcFetch,
  type RpcFetchStub,
  type RpcStubReply,
} from "../../../../rpc-fetch-stub.ts"
import { putSession, putState, stateWith } from "../../../../session-store.ts"

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  fetchStub?.restore()
  fetchStub = undefined
  useNavDrawer.setState({ open: false, tab: "turns" })
})

describe("UsageCard", () => {
  it("いちばん逼迫している枠の割合を出し、押すと引き出しを「使用量」のタブで開く", async () => {
    const replies = { answering: true }
    fetchStub = stubRpcFetch((call): RpcStubReply => {
      if (!replies.answering) {
        return { kind: "pending" }
      }
      if (call.procedure === "contextUsage/report") {
        return rpcOutput(readyContextUsage())
      }
      if (call.procedure === "planUsage/report") {
        return rpcOutput(readyPlanUsage())
      }
      return { kind: "pending" }
    })
    putSession(stateWith({ finishedTurnCount: 0 }))
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <UsageCard />
      </QueryClientProvider>,
    )

    const card = await screen.findByRole("button", {
      name: "使用量 7日 61%。押すと使用量を開く",
    })
    expect(card.textContent).toBe("61%")
    expect(card.hasAttribute("aria-haspopup")).toBe(false)
    await waitFor(() => {
      expect(card.hasAttribute("aria-busy")).toBe(false)
    })

    fireEvent.click(card)

    expect(document.activeElement).toBe(card)
    expect(useNavDrawer.getState()).toMatchObject({ open: true, tab: "usage" })

    replies.answering = false
    act(() => {
      putState(stateWith({ finishedTurnCount: 1 }))
    })
    expect(card.getAttribute("aria-busy")).toBe("true")

    replies.answering = true
    act(() => {
      putState(stateWith({ finishedTurnCount: 2 }))
    })
    await waitFor(() => {
      expect(card.hasAttribute("aria-busy")).toBe(false)
    })
  })
})
