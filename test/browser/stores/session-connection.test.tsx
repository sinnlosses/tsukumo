// `useSessionConnection` が届いたフレームを捌くことを見る。
// 日記が書き上がったとき（`diary-written`）、成果の画面のクエリが取り直し対象になる。
// `events` は描画の手前（rAF）まで溜めて1回で store へ渡し、ページが隠れている間は表に戻るまで溜める。

import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, render, renderHook } from "@testing-library/react"
import { isPlainObject } from "remeda"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { TabTitle } from "../../../src/browser/components/app/tab-title.tsx"
import { Dispatch } from "../../../src/browser/components/page/conversation/components/dispatch/dispatch.tsx"
import { queryClient } from "../../../src/browser/lib/query-client.ts"
import type { connectSessionSocket } from "../../../src/browser/lib/socket.ts"
import { rpc } from "../../../src/browser/stores/rpc.ts"
import { useSessionOverview } from "../../../src/browser/stores/session-overview.ts"
import { useSession, useSessionConnection } from "../../../src/browser/stores/session.ts"
import type { NoticeEvent } from "../../../src/shared/contract/host.ts"
import { PROTOCOL_VERSION, type ServerFrame } from "../../../src/shared/frame.ts"
import type { StampedPendingAsk } from "../../../src/shared/session-driver/pending-ask.ts"
import type { SessionEvent } from "../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../src/shared/session/session-fold.ts"
import { sessionOverviewOf } from "../../../src/shared/session/session-overview.ts"
import { INITIAL_SESSION_STATE } from "../../../src/shared/session/session-state.ts"
import { dateKey } from "../../fixture/date-key.ts"
import { reportEvent } from "../../fixture/report-event.ts"
import { requestEvent } from "../../fixture/session-event.ts"
import { checkedSessionSlot } from "../../fixture/session-slot.ts"
import { createTestQueryClient } from "../query-client.tsx"
import { putSession, stateWith } from "../session-store.ts"

type SessionSocketHandlers = Parameters<typeof connectSessionSocket>[1]

type SentCall = { readonly procedure: string; readonly input: unknown }

let handlers: SessionSocketHandlers | undefined = undefined
let sentCalls: SentCall[] = []
let selectedSlots: number[] = []

vi.mock("../../../src/browser/lib/socket.ts", () => ({
  connectSessionSocket: (_path: string, given: SessionSocketHandlers) => {
    handlers = given
    return {
      selectSlot: (slot: number) => {
        selectedSlots.push(slot)
      },
      commandLink: {
        call: (path: readonly string[], input: unknown) => {
          sentCalls.push({ procedure: path.join("."), input })
          return Promise.resolve(undefined)
        },
      },
      close: () => {},
    }
  },
}))

const ACHIEVEMENT_DAY_KEY = rpc.achievement.day.queryKey({ input: { kind: "today" } })

/** 予約された描画の手前の呼び出し。`runAnimationFrame` で1回ぶん流す。 */
let animationFrames: Map<number, FrameRequestCallback> = new Map()
let nextAnimationFrameId = 1
let pageHidden = false
const unsubscribers: (() => void)[] = []

beforeEach(() => {
  queryClient.setQueryData(ACHIEVEMENT_DAY_KEY, { kind: "unknown" })
  animationFrames = new Map()
  sentCalls = []
  selectedSlots = []
  window.sessionStorage.clear()
  pageHidden = false
  window.history.replaceState(null, "", "/?t=architectural-token")
  vi.spyOn(document, "hidden", "get").mockImplementation(() => pageHidden)
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextAnimationFrameId++
    animationFrames.set(id, callback)
    return id
  })
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    animationFrames.delete(id)
  })
})

afterEach(() => {
  cleanup()
  for (const unsubscribe of unsubscribers.splice(0)) {
    unsubscribe()
  }
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  queryClient.clear()
  handlers = undefined
})

function connect(): SessionSocketHandlers {
  renderHook(() => {
    useSessionConnection()
  })
  if (handlers === undefined) {
    throw new Error("接続が張られていない")
  }
  return handlers
}

function eventsFrame(...events: readonly SessionEvent[]): ServerFrame {
  return { type: "events", events: events.map((event) => ({ event, at: 0 })) }
}

function isInvalidated(): boolean {
  return queryClient.getQueryState(ACHIEVEMENT_DAY_KEY)?.isInvalidated === true
}

function setPageHidden(hidden: boolean): void {
  pageHidden = hidden
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
}

function runAnimationFrame(): void {
  const callbacks = [...animationFrames.values()]
  animationFrames = new Map()
  act(() => {
    for (const callback of callbacks) {
      callback(0)
    }
  })
}

function countSets(): () => number {
  let sets = 0
  unsubscribers.push(
    useSession.subscribe((next, previous) => {
      if (next.state !== previous.state) {
        sets += 1
      }
    }),
  )
  return () => sets
}

function recordKinds(): readonly string[] {
  return useSession.getState().state.records.map((record) => record.kind)
}

/** 繋いだ接続へ送られたタブの知らせの中身（送った順）。 */
function viewNotices(): readonly unknown[] {
  return sentCalls.flatMap(({ procedure, input }) =>
    procedure === "host.noticeView" && isPlainObject(input) ? [input["notice"]] : [],
  )
}

const REQUEST = requestEvent()
const SPEECH: SessionEvent = { kind: "speech", text: "架空のセリフ", expression: "default" }
const PARTIAL_UTTERANCE: SessionEvent = { kind: "partial-utterance", text: "架空の書きかけ" }
const COMPLETED: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
const PERMISSION: StampedPendingAsk = {
  kind: "permission",
  id: "ask-1",
  toolName: "Read",
  input: {},
  askedAt: 0,
}

describe("useSessionConnection（断られた URL）", () => {
  it("URL にトークンが無いと、繋がずに断られた状態にする", () => {
    window.history.replaceState(null, "", "/")

    renderHook(() => {
      useSessionConnection()
    })

    expect(handlers).toBeUndefined()
    expect(useSession.getState().connection).toBe("refused")
    expect(useSession.getState().linkLost).toBe(true)
  })

  it("空のトークンも、繋がずに断られた状態にする", () => {
    window.history.replaceState(null, "", "/?t=")

    renderHook(() => {
      useSessionConnection()
    })

    expect(handlers).toBeUndefined()
    expect(useSession.getState().connection).toBe("refused")
  })

  it("トークンがあれば繋ぎ、断られたと知らされたら断られた状態になる", () => {
    const given = connect()

    act(() => {
      given.onStatusChange("closed")
      given.onStatusChange("refused")
    })

    expect(useSession.getState().connection).toBe("refused")
  })
})

describe("useSessionConnection（全セッションの概況）", () => {
  it("届いた概況と描いている番号を store に残し、接続が切れても消さない", () => {
    const connected = connect()
    const overview = sessionOverviewOf(
      { slot: checkedSessionSlot(2), cwd: "/架空の作業ツリー", state: INITIAL_SESSION_STATE },
      0,
    )

    act(() => {
      connected.onOverviews([overview])
      connected.onSlotShown(overview.slot)
      connected.onStatusChange("closed")
    })

    expect(useSessionOverview.getState().overviews).toEqual([overview])
    expect(useSessionOverview.getState().shown).toEqual({ kind: "drawn", slot: 2 })
  })

  it("同じタブを開き直すと、最後に描いていた番号を選んでから繋ぐ", () => {
    const connected = connect()
    act(() => {
      connected.onSlotShown(checkedSessionSlot(3))
    })
    cleanup()

    connect()

    expect(selectedSlots).toEqual([3])
  })

  it("URL が名指した番号を最初の1回だけ選び、開き直すとあとから描いた番号を選ぶ", () => {
    window.history.replaceState(null, "", "/?t=architectural-token&session=2#?turn=1")
    const connected = connect()
    expect(selectedSlots).toEqual([2])
    expect(window.location.search + window.location.hash).toBe("?t=architectural-token#?turn=1")
    act(() => {
      connected.onSlotShown(checkedSessionSlot(3))
    })
    cleanup()

    connect()

    expect(selectedSlots).toEqual([2, 3])
  })

  it.each(["0", "1.5", "架空", ""])("番号として読めない名指し「%s」は選ばない", (named) => {
    window.history.replaceState(null, "", `/?t=architectural-token&session=${named}`)

    connect()

    expect(selectedSlots).toEqual([])
  })
})

describe("useSessionConnection（日記の書き上がり）", () => {
  it("diary-written を含むフレームで、成果の画面のクエリを取り直し対象にする", () => {
    const connected = connect()

    connected.onFrame(eventsFrame({ kind: "diary-written", date: dateKey("2026-09-24") }))

    expect(isInvalidated()).toBe(true)
  })

  it("繋ぎ直しの hello でも取り直し対象にする（切断中に書き上がったぶんを拾う）", () => {
    const connected = connect()

    connected.onFrame({
      type: "hello",
      protocolVersion: PROTOCOL_VERSION,
      state: INITIAL_SESSION_STATE,
    })

    expect(isInvalidated()).toBe(true)
  })

  it("diary-written を含まないフレームでは取り直し対象にしない", () => {
    const connected = connect()

    connected.onFrame(eventsFrame({ kind: "diary-requested", date: dateKey("2026-09-24") }))

    expect(isInvalidated()).toBe(false)
  })
})

describe("useSessionConnection（届くフレームの束ね方）", () => {
  it("描画の手前までに届いた2つの events は、1回の差し替えで両方畳まれる", () => {
    putSession(INITIAL_SESSION_STATE)
    const connected = connect()
    const sets = countSets()

    connected.onFrame(eventsFrame(REQUEST))
    connected.onFrame(eventsFrame(SPEECH))
    expect(sets()).toBe(0)

    runAnimationFrame()

    expect(sets()).toBe(1)
    expect(useSession.getState().state.turn.kind).toBe("running")
    expect(recordKinds()).toEqual(["request", "speech"])
  })

  it("hello は描画を待たずにその場で姿を置き換え、溜めていた events は捨てる", () => {
    putSession(INITIAL_SESSION_STATE)
    const connected = connect()
    const generation = useSession.getState().generation
    const replaced = stateWith({ nextTurnId: 7 })

    connected.onFrame(eventsFrame(REQUEST))
    connected.onFrame({ type: "hello", protocolVersion: PROTOCOL_VERSION, state: replaced })

    expect(useSession.getState().state).toBe(replaced)
    expect(useSession.getState().generation).toBe(generation + 1)

    runAnimationFrame()

    expect(useSession.getState().state).toBe(replaced)
  })

  it("1回に束ねても、report と turn-finished は届いた順に畳まれる", () => {
    putSession(INITIAL_SESSION_STATE)
    const connected = connect()
    connected.onFrame(eventsFrame(REQUEST))
    runAnimationFrame()
    const before = useSession.getState().state
    const report = reportEvent({ toolUseId: "toolu_r1" })
    const finished: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
    const next = requestEvent("架空の次の依頼")

    connected.onFrame(eventsFrame(report))
    connected.onFrame(eventsFrame(finished))
    connected.onFrame(eventsFrame(next))
    runAnimationFrame()

    expect(useSession.getState().state).toEqual(
      [report, finished, next].reduce((state, event) => applySessionEvent(state, event, 0), before),
    )
    // 次の依頼が終わりより後に畳まれたので、ターンは走っている。
    expect(useSession.getState().state.turn.kind).toBe("running")
  })
})

describe("useSessionConnection（ページが隠れている間）", () => {
  it("隠れている間は差し替えず、表に戻ると1回で最新の姿になる", () => {
    putSession(INITIAL_SESSION_STATE)
    const connected = connect()
    const sets = countSets()

    connected.onFrame(eventsFrame(REQUEST))
    setPageHidden(true)
    connected.onFrame(eventsFrame(SPEECH))
    // 隠れる前に予約した描画の手前の呼び出しが、隠れたあとに呼ばれても渡さない。
    runAnimationFrame()
    expect(sets()).toBe(0)

    setPageHidden(false)

    expect(sets()).toBe(1)
    expect(recordKinds()).toEqual(["request", "speech"])
  })

  it("隠れている間に溜めても、report と turn-finished は届いた順に畳まれる", () => {
    putSession(INITIAL_SESSION_STATE)
    const connected = connect()
    connected.onFrame(eventsFrame(REQUEST))
    runAnimationFrame()
    const before = useSession.getState().state
    const report = reportEvent({ toolUseId: "toolu_r1" })
    const finished: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }
    const next = requestEvent("架空の次の依頼")

    setPageHidden(true)
    connected.onFrame(eventsFrame(report))
    connected.onFrame(eventsFrame(finished))
    connected.onFrame(eventsFrame(next))
    setPageHidden(false)

    expect(useSession.getState().state).toEqual(
      [report, finished, next].reduce((state, event) => applySessionEvent(state, event, 0), before),
    )
    expect(useSession.getState().state.turn.kind).toBe("running")
  })

  it.each<SessionEvent>([
    REQUEST,
    { kind: "turn-started" },
    { kind: "pending-changed", pending: [PERMISSION] },
    COMPLETED,
    { kind: "turn-resumed" },
    { kind: "session-ended", reason: "架空の終わり" },
  ])(
    "隠れていても $kind を含むフレームが来たら、溜めた分と合わせて到着順に1回で渡す",
    (boundary) => {
      putSession(INITIAL_SESSION_STATE)
      const connected = connect()
      const before = useSession.getState().state
      const sets = countSets()

      setPageHidden(true)
      connected.onFrame(eventsFrame(SPEECH))
      connected.onFrame(eventsFrame(PARTIAL_UTTERANCE))
      expect(sets()).toBe(0)

      act(() => {
        connected.onFrame(eventsFrame(boundary))
      })

      expect(sets()).toBe(1)
      expect(useSession.getState().state).toEqual(
        [SPEECH, PARTIAL_UTTERANCE, boundary].reduce(
          (state, event) => applySessionEvent(state, event, 0),
          before,
        ),
      )
    },
  )

  it("隠れている間、ターンの境目でないフレームは部分発話を含んでも表に戻るまで溜まる", () => {
    putSession(INITIAL_SESSION_STATE)
    const connected = connect()
    const sets = countSets()

    setPageHidden(true)
    connected.onFrame(eventsFrame(SPEECH, PARTIAL_UTTERANCE))
    runAnimationFrame()

    expect(sets()).toBe(0)
    expect(recordKinds()).toEqual([])
  })

  it.each<{
    readonly ended: string
    readonly report: SessionEvent
    readonly title: string
    readonly notice: NoticeEvent
  }>([
    { ended: "完了", report: reportEvent(), title: "✓ tsukumo", notice: "done" },
    {
      ended: "止めた",
      report: reportEvent({
        task: {
          kind: "task",
          id: "fictional-task",
          name: "架空の作業",
          outcome: "stopped",
          genre: "work",
        },
      }),
      title: "‖ tsukumo",
      notice: "stopped",
    },
  ])(
    "隠れてから始まったターンが「$ended」で終わると、題に印が付き $notice の知らせを1回上げる",
    ({ report, title, notice }) => {
      document.title = "tsukumo"
      putSession(INITIAL_SESSION_STATE)
      render(
        <QueryClientProvider client={createTestQueryClient()}>
          <TabTitle />
          <Dispatch />
        </QueryClientProvider>,
      )
      const connected = connect()

      setPageHidden(true)
      act(() => {
        connected.onFrame(eventsFrame(REQUEST))
      })
      act(() => {
        connected.onFrame(eventsFrame(report, COMPLETED))
      })

      expect(document.title).toBe(title)
      expect(viewNotices()).toEqual([{ kind: "raise", event: notice }])
    },
  )

  it("隠れている間に届いた多数の events は、表に戻ると今の形（まとめて1回）で畳んだ姿と等しい", () => {
    putSession(INITIAL_SESSION_STATE)
    const connected = connect()
    const sets = countSets()
    const speeches: SessionEvent[] = Array.from({ length: 50 }, (_, index) => ({
      kind: "speech",
      text: `架空のセリフ${String(index)}`,
      expression: "default",
    }))
    const expected = [REQUEST, ...speeches].reduce(
      (next, event) => applySessionEvent(next, event, 0),
      INITIAL_SESSION_STATE,
    )

    connected.onFrame(eventsFrame(REQUEST))
    setPageHidden(true)
    for (const speech of speeches) {
      connected.onFrame(eventsFrame(speech))
    }
    expect(sets()).toBe(0)

    setPageHidden(false)

    expect(useSession.getState().state).toEqual(expected)
    expect(sets()).toBe(1)
  })

  it("隠れている間のすぐ渡す種類を含むフレームは、畳んだ分と合わせてその場で1回 set する", () => {
    putSession(INITIAL_SESSION_STATE)
    const connected = connect()
    const sets = countSets()

    setPageHidden(true)
    connected.onFrame(eventsFrame(SPEECH))
    connected.onFrame(eventsFrame(SPEECH))
    expect(sets()).toBe(0)
    connected.onFrame(eventsFrame(REQUEST))

    expect(sets()).toBe(1)
    expect(recordKinds()).toEqual(["speech", "speech", "request"])
  })

  it("隠れている間に版の食い違いの hello が来たら、あとの events を畳まず表に戻っても食い違いのまま", () => {
    putSession(INITIAL_SESSION_STATE)
    const connected = connect()

    setPageHidden(true)
    connected.onFrame(eventsFrame(SPEECH))
    connected.onFrame({
      type: "hello",
      protocolVersion: PROTOCOL_VERSION + 1,
      state: stateWith({ nextTurnId: 7 }),
    })
    connected.onFrame(eventsFrame(SPEECH))
    setPageHidden(false)

    expect(useSession.getState().protocol).toBe("mismatched")
    expect(useSession.getState().state).toEqual(INITIAL_SESSION_STATE)
  })

  it("隠れていても hello はその場で置き換え、表に戻ったときに溜めた events を渡さない", () => {
    putSession(INITIAL_SESSION_STATE)
    const connected = connect()
    const replaced = stateWith({ nextTurnId: 7 })

    setPageHidden(true)
    connected.onFrame(eventsFrame(SPEECH))
    connected.onFrame({ type: "hello", protocolVersion: PROTOCOL_VERSION, state: replaced })
    expect(useSession.getState().state).toBe(replaced)

    setPageHidden(false)

    expect(useSession.getState().state).toBe(replaced)
  })
})
