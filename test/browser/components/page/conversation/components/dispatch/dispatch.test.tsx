import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { Dispatch } from "../../../../../../../src/browser/components/page/conversation/components/dispatch/dispatch.tsx"
import { useComposerDraft } from "../../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import { useInquiryDraft } from "../../../../../../../src/browser/components/page/conversation/stores/inquiry-draft.ts"
import { useLanePick } from "../../../../../../../src/browser/components/page/conversation/stores/lane-pick.ts"
import { GRID_ROOM_STATUS_MESSAGE_KIND } from "../../../../../../../src/browser/lib/grid-key.ts"
import { useSession } from "../../../../../../../src/browser/stores/session.ts"
import type { NoticeEvent } from "../../../../../../../src/shared/contract/host.ts"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../src/shared/session/session-state.ts"
import {
  laneOf,
  laneStartedEvent,
  MAIN_PARALLEL_PLAN_EVENT,
} from "../../../../../../fixture/lane.ts"
import { reportEvent } from "../../../../../../fixture/report-event.ts"
import { requestEvent } from "../../../../../../fixture/session-event.ts"
import { requestRecord, workPlanRecord } from "../../../../../../fixture/session-record.ts"
import { embedInGrid } from "../../../../../grid-parent.ts"
import { createTestQueryClient } from "../../../../../query-client.tsx"
import {
  advanceState,
  type CommandSpy,
  putSession,
  putState,
  type SentCommand,
  stateWith,
} from "../../../../../session-store.ts"

afterEach(() => {
  cleanup()
  // 組み立て中の答えはモジュール単位で残るので、次のテストへ持ち越さない。
  useInquiryDraft.setState(useInquiryDraft.getInitialState(), true)
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
  useLanePick.setState(useLanePick.getInitialState(), true)
  document.title = "tsukumo"
})

function renderDispatch(stateOverrides: Partial<SessionState>, spy?: CommandSpy): void {
  putSession({ ...INITIAL_SESSION_STATE, ...stateOverrides }, spy)
  // 中の `<Composer>` が `@` 補完の一覧を `useQuery` で取るので Provider が要る
  // （この検査では取りに行かないが、hook そのものは呼ばれる）。
  const client = createTestQueryClient()
  render(
    <QueryClientProvider client={client}>
      <Dispatch />
    </QueryClientProvider>,
  )
}

/** 送ったコマンドのうち、タブの知らせの中身（送った順）。 */
function viewNoticesIn(sent: readonly SentCommand[]): readonly unknown[] {
  return sent
    .filter((command) => command.procedure === "host.noticeView")
    .map((command) => command["notice"])
}

describe("Dispatch", () => {
  it("答え待ちが無いときはタブのタイトルをそのまま保つ", () => {
    document.title = "tsukumo"
    renderDispatch({ pending: [] })

    expect(document.title).toBe("tsukumo")
  })

  it("答え待ちがあるとタブのタイトルの先頭に「● 」を付ける", () => {
    document.title = "tsukumo"
    renderDispatch({
      pending: [{ kind: "permission", id: "ask-1", toolName: "Bash", input: {}, askedAt: 0 }],
    })

    expect(document.title).toBe("● tsukumo")
  })

  it("作業中でワークプランがあれば、印の後ろに位置と今のフェーズの名前を足す", () => {
    document.title = "tsukumo"
    renderDispatch({
      turn: { kind: "running", startedAt: 0 },
      records: [requestRecord(), workPlanRecord({ current: 1 })],
    })

    expect(document.title).toBe("… 2/2 架空のフェーズB · tsukumo")
  })

  describe("レーンが2つあるとき", () => {
    const laneA = laneOf("T-a", "wf-a")
    const laneB = laneOf("T-b", "wf-b")
    const applyEvent = (state: SessionState, event: SessionEvent) =>
      applySessionEvent(state, event, 0)
    const twoLanes = {
      turn: { kind: "running", startedAt: 0 },
      records: [
        requestEvent(),
        MAIN_PARALLEL_PLAN_EVENT,
        laneStartedEvent(laneA),
        laneStartedEvent(laneB),
      ].reduce(applyEvent, INITIAL_SESSION_STATE).records,
      backgroundTasks: [laneA, laneB].map((lane) => ({
        taskId: lane.run,
        kind: "workflow" as const,
        description: "架空の流れ",
      })),
    } as const

    it("ピルが追随するレーンのタスク ID・位置・今のフェーズの名前が題に出る", () => {
      renderDispatch(twoLanes)

      expect(document.title).toBe("… T-b 2/4 架空の実装 · tsukumo")
    })

    it("選んだレーンの題に替わる", () => {
      useLanePick.getState().pickLane(0, laneA.taskId, laneA.run, false)
      renderDispatch(twoLanes)

      expect(document.title).toBe("… T-a 2/4 架空の実装 · tsukumo")
    })
  })

  it("ワークプランの無い作業中は印だけ", () => {
    document.title = "tsukumo"
    renderDispatch({ turn: { kind: "running", startedAt: 0 }, records: [requestRecord()] })

    expect(document.title).toBe("… tsukumo")
  })

  it("雑談モードでは位置もフェーズの名前も足さない", () => {
    document.title = "tsukumo"
    renderDispatch({
      chatMode: true,
      turn: { kind: "running", startedAt: 0 },
      records: [requestRecord(), workPlanRecord({ current: 1 })],
    })

    expect(document.title).toBe("tsukumo")
  })

  const COMPLETED: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
  const FAILED: SessionEvent = {
    kind: "turn-finished",
    outcome: { kind: "failed", cause: { kind: "api-error" } },
  }

  it.each<{
    readonly ended: string
    readonly events: readonly SessionEvent[]
    readonly hiddenTitle: string
    readonly shownTitle: string
    readonly notice: NoticeEvent
  }>([
    {
      ended: "完了",
      events: [reportEvent(), COMPLETED],
      hiddenTitle: "✓ tsukumo",
      shownTitle: "tsukumo",
      notice: "done",
    },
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
      hiddenTitle: "‖ tsukumo",
      shownTitle: "tsukumo",
      notice: "stopped",
    },
    {
      ended: "失敗",
      events: [FAILED],
      hiddenTitle: "✕ tsukumo",
      shownTitle: "✕ tsukumo",
      notice: "failed",
    },
  ])(
    "隠れているあいだに「$ended」で終わると題に印が付き $notice の知らせを上げ、表に戻ると完了と止めたの印だけ外れて知らせを外す",
    ({ events, hiddenTitle, shownTitle, notice }) => {
      document.title = "tsukumo"
      const sent: SentCommand[] = []
      const working = applySessionEvent(INITIAL_SESSION_STATE, requestEvent(), 0)
      renderDispatch(working, (command) => sent.push(command))
      const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true)

      act(() => {
        advanceState(events.reduce((state, event) => applySessionEvent(state, event, 0), working))
      })
      expect(document.title).toBe(hiddenTitle)
      expect(viewNoticesIn(sent)).toEqual([{ kind: "raise", event: notice }])

      hidden.mockReturnValue(false)
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"))
      })
      expect(document.title).toBe(shownTitle)
      expect(viewNoticesIn(sent)).toEqual([{ kind: "raise", event: notice }, { kind: "clear" }])
    },
  )

  it("隠れているあいだにお伺いが届くと答え待ちの知らせを上げる", () => {
    const sent: SentCommand[] = []
    const working = applySessionEvent(INITIAL_SESSION_STATE, requestEvent(), 0)
    renderDispatch(working, (command) => sent.push(command))
    vi.spyOn(document, "hidden", "get").mockReturnValue(true)

    act(() => {
      advanceState({
        ...working,
        pending: [{ kind: "permission", id: "ask-1", toolName: "Bash", input: {}, askedAt: 0 }],
      })
    })

    expect(viewNoticesIn(sent)).toEqual([{ kind: "raise", event: "awaiting-answer" }])
  })

  const DENIED: SessionEvent = {
    kind: "permission-denied",
    denial: { toolUseId: "deny-1", toolName: "Bash", reason: "架空の理由" },
  }

  it("許可のお願いを出したままターンが終わると、タブのタイトルの先頭に「● 」を付ける", () => {
    document.title = "tsukumo"
    renderDispatch(
      [requestEvent(), DENIED, COMPLETED].reduce(
        (state, event) => applySessionEvent(state, event, 0),
        INITIAL_SESSION_STATE,
      ),
    )

    expect(document.title).toBe("● tsukumo")
  })

  it("隠れているあいだに許可のお願いが届くと答え待ちの知らせを上げる", () => {
    const sent: SentCommand[] = []
    const working = applySessionEvent(INITIAL_SESSION_STATE, requestEvent(), 0)
    renderDispatch(working, (command) => sent.push(command))
    vi.spyOn(document, "hidden", "get").mockReturnValue(true)

    act(() => {
      advanceState(applySessionEvent(working, DENIED, 0))
    })

    expect(viewNoticesIn(sent)).toEqual([{ kind: "raise", event: "awaiting-answer" }])
  })

  it("見ているあいだに終わると知らせを上げず、そのあと隠れて表に戻っても外す知らせを送らない", () => {
    const sent: SentCommand[] = []
    const working = applySessionEvent(INITIAL_SESSION_STATE, requestEvent(), 0)
    renderDispatch(working, (command) => sent.push(command))
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false)

    act(() => {
      advanceState(applySessionEvent(working, FAILED, 0))
    })
    hidden.mockReturnValue(true)
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
    })
    hidden.mockReturnValue(false)
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
    })

    expect(viewNoticesIn(sent)).toEqual([])
  })

  it("格子の iframe の中では、状態の語が替わるたびに1回だけ、語だけを格子へ渡す", () => {
    const grid = embedInGrid()
    const pending = [
      { kind: "permission", id: "ask-1", toolName: "Bash", input: {}, askedAt: 0 },
    ] as const satisfies SessionState["pending"]
    const running = { kind: "running", startedAt: 0 } as const
    document.title = "tsukumo"
    renderDispatch({ pending })
    const advance = (patch: Partial<SessionState>): void => {
      act(() => {
        putState(stateWith(patch))
      })
    }
    advance({ pending, turn: running, records: [requestRecord()] })
    advance({ turn: running, records: [requestRecord()] })
    advance({ turn: running, records: [requestRecord(), workPlanRecord({ current: 1 })] })

    expect(document.title).toBe("… 2/2 架空のフェーズB · tsukumo")
    expect(grid.received()).toEqual([
      { kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "awaiting-answer" },
      { kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "working" },
    ])
  })

  it("格子の iframe の中では、最初の hello が届くまで状態の語を渡さない", () => {
    const grid = embedInGrid()
    act(() => {
      useSession.setState(useSession.getInitialState(), true)
    })
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <Dispatch />
      </QueryClientProvider>,
    )

    expect(grid.received()).toEqual([])

    const done = [requestEvent(), reportEvent(), COMPLETED].reduce(
      (state, event) => applySessionEvent(state, event, 0),
      INITIAL_SESSION_STATE,
    )
    act(() => {
      putState(done)
    })

    expect(grid.received()).toEqual([{ kind: GRID_ROOM_STATUS_MESSAGE_KIND, status: "done" }])
  })
})
