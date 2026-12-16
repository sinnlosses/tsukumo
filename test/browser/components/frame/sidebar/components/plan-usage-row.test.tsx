import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { PlanUsageRow } from "../../../../../../src/browser/components/frame/sidebar/components/plan-usage-row.tsx"
import type { PlanUsageState } from "../../../../../../src/browser/components/frame/sidebar/domain/plan-window.ts"
import { planUsage } from "../../../../../fixture/plan-usage.ts"

const TAKEN_AT = epochOf("2026-12-04T18:03:00Z")

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("PlanUsageRow", () => {
  it("開いたまま日付をまたぐと、見出しに取った日付が付く", () => {
    vi.setSystemTime(epochOf("2026-12-04T18:05:00Z"))
    renderRow({ kind: "ready", usage: planUsage(), takenAt: TAKEN_AT })
    expect(screen.getByText("18:03 時点")).toBeDefined()

    vi.setSystemTime(epochOf("2026-12-05T20:05:00Z"))
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(screen.getByText("12/4 18:03 時点")).toBeDefined()
  })

  it("前の日に失敗した見出しに、失敗した日付が付く", () => {
    vi.setSystemTime(epochOf("2026-12-05T20:05:00Z"))
    renderRow({ kind: "unavailable", takenAt: TAKEN_AT })

    expect(screen.getByText("12/4 18:03 に失敗")).toBeDefined()
  })

  it("休止中は失敗の印と「に失敗」を出さず、休止中の一言を出す", () => {
    vi.setSystemTime(epochOf("2026-12-05T20:05:00Z"))
    renderRow({ kind: "hibernating" })

    expect(screen.getByText("休止中。依頼を送ると取り直す")).toBeDefined()
    expect(screen.queryByText(/に失敗/)).toBeNull()
    expect(screen.queryByText("プラン使用量を取れませんでした。↻ で取り直せます")).toBeNull()
  })

  it("休止中は取り直すを押せない", () => {
    renderRow({ kind: "hibernating" })

    const refresh = screen.getByRole("button", { name: "プラン使用量を取り直す" })
    expect(refresh.getAttribute("aria-disabled")).toBe("true")
  })

  it("過ぎた戻る時刻は「に戻った」、別の日の戻る時刻は日付付きの「に戻る」", () => {
    vi.setSystemTime(epochOf("2026-12-05T19:00:00Z"))
    renderRow({
      kind: "ready",
      usage: planUsage({
        fiveHour: { utilization: 34, resetsAt: epochOf("2026-12-04T20:00:00Z") },
        sevenDay: { utilization: 61, resetsAt: epochOf("2026-12-06T20:00:00Z") },
        modelWindows: [],
      }),
      takenAt: TAKEN_AT,
    })

    expect(screen.getByText("12/4 20:00に戻った")).toBeDefined()
    expect(screen.queryByText("12/4 20:00に戻る")).toBeNull()
    expect(screen.getByText("12/6 20:00に戻る")).toBeDefined()
  })
})

function renderRow(state: PlanUsageState): void {
  render(
    <PlanUsageRow
      planUsage={{
        state,
        source: { kind: "after", finishedTurnCount: 0 },
        fetching: false,
        retry: vi.fn<() => void>(),
      }}
    />,
  )
}

function epochOf(instant: string): number {
  return Temporal.Instant.from(instant).epochMilliseconds
}
