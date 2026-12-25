import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { SidebarFooter } from "../../../../../../src/browser/components/frame/sidebar/components/sidebar-footer.tsx"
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
})

const ATTRIBUTE = "data-finished-turn-count"

describe("SidebarFooter", () => {
  it("目盛りの口は、出している値を取ったときの終わったターンの数を出す。取り直しの間、コンテキストは出さず、プラン使用量は前の数のまま", async () => {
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
        <SidebarFooter />
      </QueryClientProvider>,
    )
    const context = screen.getByTitle("コンテキスト")
    const plan = screen.getByTitle("5時間")
    const week = screen.getByTitle("7日")

    await waitFor(() => {
      expect(context.getAttribute(ATTRIBUTE)).toBe("0")
      expect(plan.getAttribute(ATTRIBUTE)).toBe("0")
    })

    replies.answering = false
    act(() => {
      putState(stateWith({ finishedTurnCount: 1 }))
    })
    expect(context.getAttribute("aria-busy")).toBe("true")
    expect(context.hasAttribute(ATTRIBUTE)).toBe(false)
    expect(plan.getAttribute("aria-busy")).toBe("true")
    expect(plan.getAttribute(ATTRIBUTE)).toBe("0")

    replies.answering = true
    act(() => {
      putState(stateWith({ finishedTurnCount: 2 }))
    })
    await waitFor(() => {
      expect(context.getAttribute(ATTRIBUTE)).toBe("2")
      expect(plan.getAttribute(ATTRIBUTE)).toBe("2")
      expect(week.getAttribute(ATTRIBUTE)).toBe("2")
    })
    expect(context.hasAttribute("aria-busy")).toBe(false)
    expect(plan.hasAttribute("aria-busy")).toBe(false)
  })

  it("プラン使用量が休止中なら、5時間・7日の目盛りは「取れていない」でなく「休止中」と読む", async () => {
    fetchStub = stubRpcFetch((call): RpcStubReply => {
      if (call.procedure === "contextUsage/report") {
        return rpcOutput(readyContextUsage())
      }
      if (call.procedure === "planUsage/report") {
        return rpcOutput({ kind: "hibernating" })
      }
      return { kind: "pending" }
    })
    putSession(stateWith({ finishedTurnCount: 0 }))
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <SidebarFooter />
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(screen.getByLabelText("5時間は休止中")).toBeDefined()
      expect(screen.getByLabelText("7日は休止中")).toBeDefined()
    })
    expect(screen.queryByLabelText(/取れていない/u)).toBeNull()
  })

  it("詳しい面を開いたまま別の目盛りを押すと、面は閉じずにその目盛りの札を示し、同じ目盛りを押すと閉じる", async () => {
    fetchStub = stubRpcFetch((call): RpcStubReply => {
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
        <SidebarFooter />
      </QueryClientProvider>,
    )
    const context = screen.getByTitle("コンテキスト")
    const fiveHour = screen.getByTitle("5時間")
    await waitFor(() => {
      expect(context.getAttribute(ATTRIBUTE)).toBe("0")
      expect(fiveHour.getAttribute(ATTRIBUTE)).toBe("0")
    })
    const detail = (): HTMLElement | null =>
      screen.queryByRole("region", { name: "使用量の詳しい面" })
    const shownTexts = (): readonly string[] =>
      Array.from(
        detail()?.querySelectorAll('[aria-current="true"]') ?? [],
        (element) => element.textContent ?? "",
      )

    fireEvent.click(context)
    expect(detail()).not.toBeNull()
    expect(context.getAttribute("aria-expanded")).toBe("true")
    expect(context.getAttribute("aria-controls")).toBe(detail()?.id)

    fireEvent.click(fiveHour)
    expect(detail()).not.toBeNull()
    expect(context.getAttribute("aria-expanded")).toBe("false")
    expect(fiveHour.getAttribute("aria-expanded")).toBe("true")
    expect(shownTexts()).toEqual([expect.stringMatching(/^5時間\d/u)])

    fireEvent.click(context)
    expect(detail()).not.toBeNull()
    expect(shownTexts()).toEqual([expect.stringMatching(/^コンテキスト\d/u)])

    fireEvent.click(context)
    expect(detail()).toBeNull()
  })
})
