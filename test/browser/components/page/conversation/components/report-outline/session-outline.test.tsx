// 左の札のセッション側（`docs/architecture/display/main-view.md`「やり取りの列」）。
// 行の材料は切り替え画面と同じなので、ここで見るのは札の中の出し方（いまの行・使用中・選んだ印・末尾の口）。

import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { ReportOutline } from "../../../../../../../src/browser/components/page/conversation/components/report-outline/report-outline.tsx"
import { useOutlineSide } from "../../../../../../../src/browser/components/page/conversation/stores/outline-side.ts"
import { useSessionSwitcherRequest } from "../../../../../../../src/browser/stores/session-switcher-request.ts"
import { FRAME_ERROR_REASON } from "../../../../../../../src/shared/frame-error-reason.ts"
import type { SessionChoice } from "../../../../../../../src/shared/session/session-choice.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../src/shared/session/session-state.ts"
import { setPageUrl } from "../../../../../../dom-setup.ts"
import { checkedSessionId } from "../../../../../../fixture/session-id.ts"
import { detailRecord, requestRecord } from "../../../../../../fixture/session-record.ts"
import { createTestQueryClient } from "../../../../../query-client.tsx"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../../../../rpc-fetch-stub.ts"
import { putSession, type CommandSpy, type SentCommand } from "../../../../../session-store.ts"

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  fetchStub?.restore()
  fetchStub = undefined
  setPageUrl("http://127.0.0.1/")
  useOutlineSide.setState({ side: "turns", shownAt: undefined })
  useSessionSwitcherRequest.setState(useSessionSwitcherRequest.getInitialState(), true)
  localStorage.clear()
})

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

function listed(sessionId: string, heading: string, ageMs: number, worktree = true): SessionChoice {
  const lastModified = Temporal.Now.instant().epochMilliseconds - ageMs
  return {
    markNumber: 1,
    sessionId: checkedSessionId(sessionId),
    lastModified,
    startedAt: lastModified - HOUR_MS,
    heading,
    worktree: "fictional-tree",
    inCurrentWorktree: worktree,
  }
}

function pinned(choice: SessionChoice): SessionChoice {
  return {
    ...choice,
    pin: { pinnedAt: choice.lastModified, expiresAt: choice.lastModified + 30 * DAY_MS },
  }
}

const OCCUPIED_ID = "c3000000-0000"
const PINNED_ID = "a1000000-0000"

const LISTED_SESSIONS = [
  listed("7b000000-0000", "架空の昨日の作業", DAY_MS),
  listed(OCCUPIED_ID, "架空の使用中の作業", MINUTE_MS),
  listed("d4000000-0000", "架空の古い作業", 5 * DAY_MS),
  listed("e5000000-0000", "架空の別の作業ツリー", HOUR_MS, false),
]

function renderOutline(
  spy: CommandSpy = () => {},
  over: Partial<Pick<SessionState, "sessions" | "turn">> = {},
): void {
  setPageUrl("http://127.0.0.1:7327/")
  fetchStub = stubRpcFetch((call) =>
    call.procedure === "sessionClaim/occupied" ? rpcOutput([OCCUPIED_ID]) : rpcOutput(undefined),
  )
  putSession(
    {
      ...INITIAL_SESSION_STATE,
      session: { kind: "identified", sessionId: checkedSessionId("fa000000-0000") },
      sessions: LISTED_SESSIONS,
      records: [requestRecord({ text: "架空のいまの依頼", turnId: 0 }), detailRecord("本文")],
      firstRequestText: "架空のいまの依頼",
      ...over,
    },
    spy,
  )
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <ReportOutline />
    </QueryClientProvider>,
  )
  fireEvent.click(screen.getByRole("tab", { name: /セッション/ }))
}

/** 本体のボタンの入れ物（選んだ印と右端の口を持つ）。 */
function itemOf(body: HTMLElement): HTMLElement {
  const item = body.parentElement
  if (item === null) {
    throw new Error("行の入れ物が無い")
  }
  return item
}

describe("左の札のセッション側", () => {
  it("一覧に無いいまのセッションを今日の先頭に「いま」で出し、この作業ツリーの昨日までだけを並べる", async () => {
    renderOutline()

    await waitFor(() => {
      expect(screen.getByRole("group", { name: "昨日" })).toBeTruthy()
    })
    const today = screen.getByRole("group", { name: "今日" })
    expect([...today.querySelectorAll("[data-session-row]")].map((row) => row.textContent)).toEqual(
      ["架空のいまの依頼いま", expect.stringMatching(/^架空の使用中の作業\d/u)],
    )
    expect(screen.queryByText("架空の古い作業")).toBeNull()
    expect(screen.queryByText("架空の別の作業ツリー")).toBeNull()
  })

  it("使用中の行は押せず、ほかの行を押すと選んだ印だけが付く", async () => {
    renderOutline()
    const occupied = await screen.findByRole("button", { name: /架空の使用中の作業/ })
    const free = screen.getByRole("button", { name: /架空の昨日の作業/ })
    await waitFor(() => {
      expect(occupied.getAttribute("aria-disabled")).toBe("true")
    })

    fireEvent.click(occupied)
    expect(itemOf(occupied).getAttribute("data-selected")).toBe("false")
    fireEvent.click(free)
    expect(itemOf(free).getAttribute("data-selected")).toBe("true")
  })

  it("行を押すと詳細が開き、同じ行をもう一度押すと閉じる", async () => {
    renderOutline()
    const free = await screen.findByRole("button", { name: /架空の昨日の作業/ })

    fireEvent.click(free)
    expect(await screen.findByRole("region", { name: /セッション 7B/u })).toBeTruthy()
    fireEvent.click(free)

    expect(screen.queryByRole("region", { name: /セッション 7B/u })).toBeNull()
  })

  it("別の行を押すと詳細がその行へ移る", async () => {
    renderOutline()
    const yesterday = await screen.findByRole("button", { name: /架空の昨日の作業/ })
    const now = screen.getByRole("button", { name: /架空のいまの依頼/ })

    fireEvent.click(yesterday)
    await screen.findByRole("region", { name: /セッション 7B/u })
    fireEvent.click(now)

    expect(await screen.findByRole("region", { name: /セッション FA/u })).toBeTruthy()
    expect(screen.queryByRole("region", { name: /セッション 7B/u })).toBeNull()
    expect(itemOf(now).getAttribute("data-selected")).toBe("true")
    expect(itemOf(yesterday).getAttribute("data-selected")).toBe("false")
  })

  it("使用中の行を押しても詳細は開かない", async () => {
    renderOutline()
    const occupied = await screen.findByRole("button", { name: /架空の使用中の作業/ })
    await waitFor(() => {
      expect(occupied.getAttribute("aria-disabled")).toBe("true")
    })

    fireEvent.click(occupied)

    expect(screen.queryByRole("region")).toBeNull()
  })

  it("行を押す・Enter を押すだけでは切り替えず、詳細のボタンで切り替えて閉じる", async () => {
    const sent: SentCommand[] = []
    renderOutline((command) => {
      sent.push(command)
    })
    const free = await screen.findByRole("button", { name: /架空の昨日の作業/ })

    fireEvent.click(free)
    fireEvent.keyDown(free, { key: "Enter" })
    const button = await screen.findByRole("button", { name: "7B に切り替える" })
    expect(sent.filter((command) => command.procedure === "session.switchSession")).toEqual([])
    fireEvent.click(button)

    expect(sent.filter((command) => command.procedure === "session.switchSession")).toHaveLength(1)
    expect(screen.queryByRole("region", { name: /セッション 7B/u })).toBeNull()
  })

  it("「やり取り」の側へ替えると詳細は閉じる", async () => {
    renderOutline()
    fireEvent.click(await screen.findByRole("button", { name: /架空の昨日の作業/ }))
    await screen.findByRole("region", { name: /セッション 7B/u })

    fireEvent.click(screen.getByRole("tab", { name: /やり取り/ }))

    expect(screen.queryByRole("region", { name: /セッション 7B/u })).toBeNull()
  })

  it("末尾の口を押すと切り替え画面を開き、押した口にフォーカスを置く", () => {
    renderOutline()
    const opener = screen.getByRole("button", { name: /ほかの作業ツリー・探す/ })

    fireEvent.click(opener)

    expect(useSessionSwitcherRequest.getState().open).toBe(true)
    expect(document.activeElement).toBe(opener)
  })

  it("いまの行だけが aria-current を持ち、aria-expanded は押すと true になる", async () => {
    renderOutline()
    const free = await screen.findByRole("button", { name: /架空の昨日の作業/ })
    const now = screen.getByRole("button", { name: /架空のいまの依頼/ })

    expect([now.getAttribute("aria-current"), free.getAttribute("aria-current")]).toEqual([
      "true",
      null,
    ])
    expect(free.getAttribute("aria-expanded")).toBe("false")
    fireEvent.click(free)

    expect(free.getAttribute("aria-expanded")).toBe("true")
  })
})

describe("左の札のセッション側の ↑↓", () => {
  const NOW_NAME = /^架空のいまの依頼/u
  const YESTERDAY_NAME = /^架空の昨日の作業/u
  const OPENER_NAME = /ほかの作業ツリー・探す/u

  async function renderedRows(
    over: Partial<Pick<SessionState, "sessions">> = {},
  ): Promise<{ readonly now: HTMLElement; readonly yesterday: HTMLElement }> {
    renderOutline(() => {}, over)
    const occupied = await screen.findByRole("button", { name: /架空の使用中の作業/u })
    await waitFor(() => {
      expect(occupied.getAttribute("aria-disabled")).toBe("true")
    })
    return {
      now: screen.getByRole("button", { name: NOW_NAME }),
      yesterday: screen.getByRole("button", { name: YESTERDAY_NAME }),
    }
  }

  function press(from: HTMLElement, key: "ArrowDown" | "ArrowUp"): Element | null {
    from.focus()
    fireEvent.keyDown(from, { key })
    return document.activeElement
  }

  function pinButtonOf(body: HTMLElement): HTMLElement {
    return within(itemOf(body)).getByRole("button", { name: "ピン留めする" })
  }

  it("行の本体から ↓↑ で使用中を飛ばして隣の行の本体へ移る", async () => {
    const { now, yesterday } = await renderedRows()

    expect(press(now, "ArrowDown")).toBe(yesterday)
    expect(press(yesterday, "ArrowUp")).toBe(now)
  })

  it("末尾の行の本体で ↓ を押しても動かない", async () => {
    const { yesterday } = await renderedRows()

    expect(press(yesterday, "ArrowDown")).toBe(yesterday)
  })

  it("「ピン留めする」からは、その行の隣の行の本体へ移る", async () => {
    const { now, yesterday } = await renderedRows()

    expect(press(pinButtonOf(now), "ArrowDown")).toBe(yesterday)
    expect(press(pinButtonOf(yesterday), "ArrowUp")).toBe(now)
  })

  it("ピンの行の「に戻る」で ↓ を押すと、次の行の本体へ移る", async () => {
    const { now } = await renderedRows({
      sessions: [pinned(listed(PINNED_ID, "架空のピンの作業", 3 * DAY_MS)), ...LISTED_SESSIONS],
    })

    const back = screen.getByRole("button", { name: "架空のピンの作業に戻る" })

    expect(press(back, "ArrowDown")).toBe(now)
  })

  it("末尾の口は ↑ で末尾の行の本体へ移り、↓ では動かない", async () => {
    const { yesterday } = await renderedRows()
    const opener = screen.getByRole("button", { name: OPENER_NAME })

    expect(press(opener, "ArrowDown")).toBe(opener)
    expect(press(opener, "ArrowUp")).toBe(yesterday)
  })

  it("詳細を開いた末尾の行で ↓ を押しても動かない", async () => {
    const { yesterday } = await renderedRows()
    fireEvent.click(yesterday)
    await screen.findByRole("region", { name: /セッション 7B/u })

    expect(press(yesterday, "ArrowDown")).toBe(yesterday)
  })
})

describe("左の札のピンの行の ↩ と挿す口", () => {
  const PINNED_SESSIONS = [
    pinned(listed(PINNED_ID, "架空のピンの作業", 3 * DAY_MS)),
    ...LISTED_SESSIONS,
  ]

  function sentOf(sent: readonly SentCommand[], procedure: string): readonly SentCommand[] {
    return sent.filter((command) => command.procedure === procedure)
  }

  it("↩ を押すと詳細を開かずに切り替える。本体を押す・Enter・Space は詳細を開くだけ", async () => {
    const sent: SentCommand[] = []
    renderOutline(
      (command) => {
        sent.push(command)
      },
      { sessions: PINNED_SESSIONS },
    )
    const body = await screen.findByRole("button", { name: "架空のピンの作業" })

    fireEvent.click(body)
    fireEvent.keyDown(body, { key: "Enter" })
    fireEvent.keyDown(body, { key: " " })
    await screen.findByRole("region", { name: /セッション A1/u })
    expect(sentOf(sent, "session.switchSession")).toEqual([])
    fireEvent.click(body)
    fireEvent.click(screen.getByRole("button", { name: "架空のピンの作業に戻る" }))

    await waitFor(() => {
      expect(sentOf(sent, "session.switchSession")).toEqual([
        { procedure: "session.switchSession", sessionId: PINNED_ID },
      ])
    })
    expect(screen.queryByRole("region")).toBeNull()
  })

  it("ターン中・委譲中は ↩ を押せず、title に理由を出す", async () => {
    const sent: SentCommand[] = []
    renderOutline(
      (command) => {
        sent.push(command)
      },
      { sessions: PINNED_SESSIONS, turn: { kind: "running", startedAt: 0 } },
    )
    const back = await screen.findByRole("button", { name: "架空のピンの作業に戻る" })

    fireEvent.click(back)

    expect(back.getAttribute("title")).toBe(FRAME_ERROR_REASON.sessionSwitchDuringTurn)
    expect(back.getAttribute("aria-disabled")).toBe("true")
    expect(sentOf(sent, "session.switchSession")).toEqual([])
  })

  it("別のウィンドウで使用中のピンの行は ↩ を押せず、title に理由を出す", async () => {
    renderOutline(() => {}, {
      sessions: [pinned(listed(OCCUPIED_ID, "架空の使用中のピン", MINUTE_MS))],
    })
    const back = await screen.findByRole("button", { name: "架空の使用中のピンに戻る" })

    await waitFor(() => {
      expect(back.getAttribute("title")).toBe("別のウィンドウで使用中")
    })
    expect(back.getAttribute("aria-disabled")).toBe("true")
  })

  it("ピンでない行の挿す口は setSessionPin を送り、ピンの行には挿す口が無い", async () => {
    const sent: SentCommand[] = []
    renderOutline(
      (command) => {
        sent.push(command)
      },
      { sessions: PINNED_SESSIONS },
    )
    const pinnedItem = itemOf(await screen.findByRole("button", { name: "架空のピンの作業" }))
    const freeItem = itemOf(screen.getByRole("button", { name: /^架空の昨日の作業/u }))

    expect(within(pinnedItem).queryByRole("button", { name: "ピン留めする" })).toBeNull()
    fireEvent.click(within(freeItem).getByRole("button", { name: "ピン留めする" }))

    await waitFor(() => {
      expect(sentOf(sent, "session.setSessionPin")).toEqual([
        { procedure: "session.setSessionPin", sessionId: "7b000000-0000", pinned: true },
      ])
    })
    expect(screen.queryByRole("region")).toBeNull()
  })

  it("詳細の頭の切り替えで、ピンでない行は挿し、ピンの行は外す", async () => {
    const sent: SentCommand[] = []
    renderOutline(
      (command) => {
        sent.push(command)
      },
      { sessions: PINNED_SESSIONS },
    )

    fireEvent.click(await screen.findByRole("button", { name: /^架空の昨日の作業/u }))
    const free = await screen.findByRole("region", { name: /セッション 7B/u })
    fireEvent.click(within(free).getByRole("button", { name: "ピン留めする" }))
    fireEvent.click(screen.getByRole("button", { name: "架空のピンの作業" }))
    const pinnedDetail = await screen.findByRole("region", { name: /セッション A1/u })
    fireEvent.click(within(pinnedDetail).getByRole("button", { name: "ピンを外す" }))

    await waitFor(() => {
      expect(sentOf(sent, "session.setSessionPin")).toEqual([
        { procedure: "session.setSessionPin", sessionId: "7b000000-0000", pinned: true },
        { procedure: "session.setSessionPin", sessionId: PINNED_ID, pinned: false },
      ])
    })
  })

  it("ピンが上限のときと、一覧に載る前のいまの行では、詳細の頭で挿せず title に理由を出す。外すのは押せる", async () => {
    const fullPins = ["a1", "a2", "a3", "a4", "a5"].map((head, index) =>
      pinned(listed(`${head}000000-0000`, `架空のピン${String(index + 1)}`, (index + 2) * DAY_MS)),
    )
    renderOutline(() => {}, { sessions: [...fullPins, ...LISTED_SESSIONS] })
    const toggleIn = async (rowName: RegExp, shortId: RegExp): Promise<HTMLElement> => {
      fireEvent.click(screen.getByRole("button", { name: rowName }))
      const detail = await screen.findByRole("region", { name: shortId })
      return within(detail).getByRole("button", { name: /ピン留めする|ピンを外す/u })
    }
    await screen.findByRole("button", { name: /^架空の昨日の作業/u })

    const full = await toggleIn(/^架空の昨日の作業/u, /セッション 7B/u)
    expect([full.getAttribute("title"), full.getAttribute("aria-disabled")]).toEqual([
      FRAME_ERROR_REASON.sessionPinFull,
      "true",
    ])
    const unlisted = await toggleIn(/^架空のいまの依頼/u, /セッション FA/u)
    expect([unlisted.getAttribute("title"), unlisted.getAttribute("aria-disabled")]).toEqual([
      FRAME_ERROR_REASON.sessionPinUnlisted,
      "true",
    ])
    const unpin = await toggleIn(/^架空のピン1$/u, /セッション A1/u)
    expect([unpin.textContent, unpin.getAttribute("aria-disabled") === "true"]).toEqual([
      "ピンを外す",
      false,
    ])
  })

  it("ピンが上限のときと、一覧に載る前のいまの行では挿す口を押せず、title に理由を出す", async () => {
    const fullPins = ["a1", "a2", "a3", "a4", "a5"].map((head, index) =>
      pinned(listed(`${head}000000-0000`, `架空のピン${String(index + 1)}`, (index + 2) * DAY_MS)),
    )
    renderOutline(() => {}, { sessions: [...fullPins, ...LISTED_SESSIONS] })
    const freeItem = itemOf(await screen.findByRole("button", { name: /^架空の昨日の作業/u }))
    const nowItem = itemOf(screen.getByRole("button", { name: /^架空のいまの依頼/u }))

    const full = within(freeItem).getByRole("button", { name: "ピン留めする" })
    const unlisted = within(nowItem).getByRole("button", { name: "ピン留めする" })

    expect([full.getAttribute("title"), full.getAttribute("aria-disabled")]).toEqual([
      FRAME_ERROR_REASON.sessionPinFull,
      "true",
    ])
    expect([unlisted.getAttribute("title"), unlisted.getAttribute("aria-disabled")]).toEqual([
      FRAME_ERROR_REASON.sessionPinUnlisted,
      "true",
    ])
  })
})
