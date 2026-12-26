import { act, render } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { TabTitle } from "../../../../src/browser/components/app/tab-title.tsx"
import { useLanePick } from "../../../../src/browser/components/page/conversation/stores/lane-pick.ts"
import { useSessionOverview } from "../../../../src/browser/stores/session-overview.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../src/shared/session/session-fold.ts"
import type { SessionOverview } from "../../../../src/shared/session/session-overview.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../src/shared/session/session-state.ts"
import { laneOf, laneStartedEvent, MAIN_PARALLEL_PLAN_EVENT } from "../../../fixture/lane.ts"
import { reportEvent } from "../../../fixture/report-event.ts"
import { requestEvent } from "../../../fixture/session-event.ts"
import { fakeSessionOverview } from "../../../fixture/session-overview.ts"
import { requestRecord, workPlanRecord } from "../../../fixture/session-record.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"
import { advanceState, putSession, stateWith } from "../../session-store.ts"

const RUNNING = { kind: "running", startedAt: 0 } as const satisfies SessionState["turn"]
const COMPLETED: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
const FAILED: SessionEvent = {
  kind: "turn-finished",
  outcome: { kind: "failed", cause: { kind: "api-error" } },
}
const WORKING = applySessionEvent(INITIAL_SESSION_STATE, requestEvent(), 0)

beforeEach(() => {
  document.title = "tsukumo"
})

function renderTitle(state: Partial<SessionState>): void {
  putSession(stateWith(state))
  render(<TabTitle />)
}

function putOverviews(overviews: readonly SessionOverview[]): void {
  act(() => {
    useSessionOverview.getState().putOverviews(overviews)
  })
}

function show(slot: number): void {
  act(() => {
    useSessionOverview.getState().showSlot(checkedSessionSlot(slot))
  })
}

function finishWith(events: readonly SessionEvent[]): void {
  act(() => {
    advanceState(events.reduce((state, event) => applySessionEvent(state, event, 0), WORKING))
  })
}

describe("TabTitle の答え待ちの件数", () => {
  it("どの件の答え待ちも数え、無くなれば描いている件の印へ戻る", () => {
    renderTitle({ turn: RUNNING, records: [requestRecord()] })
    putOverviews([
      fakeSessionOverview(1, { status: "working" }),
      fakeSessionOverview(2, { status: "awaiting-answer" }),
      fakeSessionOverview(3, { status: "awaiting-answer" }),
    ])
    show(1)
    expect(document.title).toBe("? 2 · tsukumo")

    putOverviews([
      fakeSessionOverview(1, { status: "working" }),
      fakeSessionOverview(2),
      fakeSessionOverview(3),
    ])
    expect(document.title).toBe("… tsukumo")
  })

  it("概況がまだ届かないあいだは、描いている件の答え待ちだけを数える", () => {
    renderTitle({
      pending: [{ kind: "permission", id: "ask-1", toolName: "Bash", input: {}, askedAt: 0 }],
    })

    expect(document.title).toBe("? 1 · tsukumo")
  })
})

describe("TabTitle の描いている件の印", () => {
  it("何も動いていなければ元の題のまま", () => {
    renderTitle({})

    expect(document.title).toBe("tsukumo")
  })

  it("作業中でワークプランがあれば、印の後ろに位置と今のフェーズの名前を足す", () => {
    renderTitle({ turn: RUNNING, records: [requestRecord(), workPlanRecord({ current: 1 })] })

    expect(document.title).toBe("… 2/2 架空のフェーズB · tsukumo")
  })

  it("雑談モードでは印を出さない", () => {
    renderTitle({
      chatMode: true,
      turn: RUNNING,
      records: [requestRecord(), workPlanRecord({ current: 1 })],
    })

    expect(document.title).toBe("tsukumo")
  })

  it("レーンがあれば、追随しているレーンか選んだレーンのタスク ID とフェーズの名前を足す", () => {
    const laneA = laneOf("T-a", "wf-a")
    const laneB = laneOf("T-b", "wf-b")
    const { records } = [
      requestEvent(),
      MAIN_PARALLEL_PLAN_EVENT,
      laneStartedEvent(laneA),
      laneStartedEvent(laneB),
    ].reduce<SessionState>(
      (state, event) => applySessionEvent(state, event, 0),
      INITIAL_SESSION_STATE,
    )
    renderTitle({
      turn: RUNNING,
      records,
      backgroundTasks: [laneA, laneB].map((lane) => ({
        taskId: lane.run,
        kind: "workflow" as const,
        description: "架空の流れ",
      })),
    })
    expect(document.title).toBe("… T-b 2/4 架空の実装 · tsukumo")

    act(() => {
      useLanePick.getState().pickLane(0, laneA.taskId, laneA.run, false)
    })
    expect(document.title).toBe("… T-a 2/4 架空の実装 · tsukumo")
  })

  it.each([
    { ended: "完了", events: [reportEvent(), COMPLETED], hidden: "✓ tsukumo", shown: "tsukumo" },
    {
      ended: "止めた",
      events: [
        reportEvent({
          task: {
            kind: "task",
            id: "fictional-task",
            name: "架空の作業",
            outcome: "stopped",
            genre: "work",
          },
        }),
        COMPLETED,
      ],
      hidden: "‖ tsukumo",
      shown: "tsukumo",
    },
    { ended: "失敗", events: [FAILED], hidden: "✕ tsukumo", shown: "✕ tsukumo" },
  ])(
    "隠れているあいだに「$ended」で終わると印が付き、表に戻ると完了と止めたの印だけ外れる",
    ({ events, hidden, shown }) => {
      renderTitle(WORKING)
      const hiddenPage = vi.spyOn(document, "hidden", "get").mockReturnValue(true)

      finishWith(events)
      expect(document.title).toBe(hidden)

      hiddenPage.mockReturnValue(false)
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"))
      })
      expect(document.title).toBe(shown)
    },
  )

  it("隠れているあいだに描く件が替わっても、前の件が終わった印を付けない", () => {
    renderTitle(WORKING)
    putOverviews([fakeSessionOverview(1), fakeSessionOverview(2)])
    show(1)
    vi.spyOn(document, "hidden", "get").mockReturnValue(true)

    act(() => {
      useSessionOverview.getState().showSlot(checkedSessionSlot(2))
      advanceState(
        [reportEvent(), COMPLETED].reduce(
          (state, event) => applySessionEvent(state, event, 0),
          WORKING,
        ),
      )
    })

    expect(document.title).toBe("tsukumo")
  })

  it("描いていた件が閉じて1件も無くなると、元の題へ戻る", () => {
    renderTitle(WORKING)
    putOverviews([fakeSessionOverview(1, { status: "working" })])
    show(1)
    expect(document.title).toBe("… tsukumo")

    putOverviews([])

    expect(document.title).toBe("tsukumo")
  })
})
