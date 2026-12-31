// 左の列のカードの題と、題を押した一覧（`docs/architecture/display/main-view.md`「やり取りの列」）。
// 行の群は `sessionMenuView` のテストが見るので、ここで見るのは開閉・選び・切り替え。

import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { Activity, type ReactElement } from "react"
import { afterEach, describe, expect, it } from "vitest"

import { ReportOutline } from "../../../../../../../src/browser/components/page/conversation/components/report-outline/report-outline.tsx"
import { useMainViewContent } from "../../../../../../../src/browser/components/page/conversation/stores/main-view-content.ts"
import { useSessionSwitcherRequest } from "../../../../../../../src/browser/stores/session-switcher-request.ts"
import { useSession } from "../../../../../../../src/browser/stores/session.ts"
import { FRAME_ERROR_REASON } from "../../../../../../../src/shared/frame-error-reason.ts"
import type { SessionChoice } from "../../../../../../../src/shared/session/session-choice.ts"
import type { SessionReportSummary } from "../../../../../../../src/shared/session/session-report-index.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../src/shared/session/session-state.ts"
import { setPageUrl } from "../../../../../../dom-setup.ts"
import { checkedReportArchiveId } from "../../../../../../fixture/report-archive.ts"
import { checkedSessionId } from "../../../../../../fixture/session-id.ts"
import { detailRecord, requestRecord } from "../../../../../../fixture/session-record.ts"
import { createTestQueryClient } from "../../../../../query-client.tsx"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../../../../rpc-fetch-stub.ts"
import { advanceState, putSession, sentTo, type SentCommand } from "../../../../../session-store.ts"

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  fetchStub?.restore()
  fetchStub = undefined
  setPageUrl("http://127.0.0.1/")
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
    worktree: worktree ? "fictional-tree" : "fictional-other",
    inCurrentWorktree: worktree,
  }
}

const CURRENT_ID = "fa000000-0000"
const OCCUPIED_ID = "c3000000-0000"
const YESTERDAY_ID = "7b000000-0000"
const ELSEWHERE_ID = "e5000000-0000"

const OCCUPIED = "架空の使用中の作業"
const YESTERDAY = "架空の昨日の作業"
const ELSEWHERE = "架空の別の作業ツリー"
const OLD = "架空の古い作業"

const LISTED_SESSIONS = [
  listed(OCCUPIED_ID, OCCUPIED, 0),
  listed(YESTERDAY_ID, YESTERDAY, DAY_MS),
  listed("d4000000-0000", OLD, 5 * DAY_MS),
  listed(ELSEWHERE_ID, ELSEWHERE, 5 * DAY_MS, false),
]

const FIRST_REQUEST = "架空のいまの依頼"

const REPORT_ONLY = {
  sessionId: checkedSessionId("ee000000-0000"),
  standing: "unlisted",
  lastSavedAt: 0,
  taskIds: ["T-2"],
  lastTaskName: "架空のレポートだけの作業",
  lastReportId: checkedReportArchiveId("2026-01-09-100000-tool-1"),
  reportCount: 1,
} as const satisfies SessionReportSummary

/** 会話の画面と同じに、`<Activity>` で隠せる形で描く。 */
function Screen(props: { readonly shown: boolean }): ReactElement {
  return (
    <QueryClientProvider client={createTestQueryClient()}>
      <Activity mode={props.shown ? "visible" : "hidden"}>
        <ReportOutline />
      </Activity>
    </QueryClientProvider>
  )
}

function renderCard(
  over: Partial<SessionState> = {},
  reports: readonly SessionReportSummary[] = [],
): {
  readonly sent: readonly SentCommand[]
  readonly show: (shown: boolean) => void
} {
  const sent: SentCommand[] = []
  setPageUrl("http://127.0.0.1:7327/")
  const replies = new Map<string, unknown>([
    ["sessionClaim/occupied", [OCCUPIED_ID]],
    ["sessionReport/list", { kind: "listed", reports }],
  ])
  fetchStub = stubRpcFetch((call) => rpcOutput(replies.get(call.procedure)))
  putSession(
    {
      ...INITIAL_SESSION_STATE,
      session: { kind: "identified", sessionId: checkedSessionId(CURRENT_ID) },
      sessions: LISTED_SESSIONS,
      records: [requestRecord({ text: FIRST_REQUEST, turnId: 0 }), detailRecord("本文")],
      firstRequestText: FIRST_REQUEST,
      ...over,
    },
    (command) => {
      sent.push(command)
    },
  )
  const { rerender } = render(<Screen shown />)
  return {
    sent,
    show: (shown) => {
      rerender(<Screen shown={shown} />)
    },
  }
}

function titleButton(): HTMLElement {
  return screen.getByRole("button", { name: /（セッションを選ぶ）$/u })
}

function searchField(): HTMLElement {
  return screen.getByRole("combobox", { name: "セッションを探す" })
}

function menuShown(): boolean {
  return screen.queryByRole("combobox", { name: "セッションを探す" }) !== null
}

/** 題を押して一覧を開き、使用中の応答が行に届くまで待つ。 */
async function openMenu(): Promise<void> {
  fireEvent.click(titleButton())
  await waitFor(() => {
    expect(bodyOf(OCCUPIED).getAttribute("aria-disabled")).toBe("true")
  })
}

function rowOf(heading: string): HTMLElement {
  return screen.getByRole("row", { name: new RegExp(`^${heading}`, "u") })
}

function bodyOf(heading: string): HTMLElement {
  const [body] = within(rowOf(heading)).getAllByRole("gridcell")
  if (body === undefined) {
    throw new Error("行の本体が無い")
  }
  return body
}

function pickedHeadings(): readonly string[] {
  return screen
    .queryAllByRole("row", { selected: true })
    .map((row) => within(row).getAllByRole("gridcell")[0]?.firstElementChild?.textContent ?? "")
}

function clickTimes(target: HTMLElement, detail: number): void {
  fireEvent.click(target, { detail })
}

function switched(sent: readonly SentCommand[]): readonly unknown[] {
  return sentTo(sent, "session.switchSession").map((command) => command["sessionId"])
}

function startRename(heading: string): void {
  clickTimes(bodyOf(heading), 1)
  clickTimes(within(rowOf(heading)).getByRole("button", { name: "題を付け直す" }), 1)
}

function titleInput(): HTMLElement {
  return screen.getByRole("textbox", { name: "セッションの題" })
}

function rowOfTitleInput(): Element {
  const row = titleInput().closest('[role="row"]')
  if (row === null) {
    throw new Error("題の入力欄が行の中に無い")
  }
  return row
}

describe("カードの頭の題", () => {
  it.each([
    ["一覧の題", { sessions: [listed(CURRENT_ID, "架空の付けた題", 0)] }, "架空の付けた題"],
    ["一覧に無ければ最初のやり取りの題", {}, FIRST_REQUEST],
    [
      "題がコマンドだけなら最初のやり取りの題",
      { sessions: [listed(CURRENT_ID, "/next-task", 0)] },
      FIRST_REQUEST,
    ],
    [
      "ほかに何も無ければ、最初のやり取りがコマンドだけでもその題",
      { firstRequestText: "/next-task" },
      "/next-task",
    ],
    [
      "やり取りが0件なら「新しいセッション」",
      { records: [], firstRequestText: undefined },
      "新しいセッション",
    ],
    [
      "やり取りが0件でも、題があればその題",
      {
        records: [],
        firstRequestText: undefined,
        sessions: [listed(CURRENT_ID, "架空の付けた題", 0)],
      },
      "架空の付けた題",
    ],
  ] as const)("%s", (_name, over, expected) => {
    renderCard(over)

    expect(titleButton().textContent).toBe(expected)
  })

  it("始め方の一覧を出しているあいだは、頭だけを出す", () => {
    renderCard()
    act(() => {
      useMainViewContent.setState({ content: { kind: "welcome" } })
    })

    const nav = screen.getByRole("navigation", { name: "やり取り" })
    expect(nav.textContent).toBe(FIRST_REQUEST)
    expect(within(nav).getAllByRole("button")).toHaveLength(1)
  })
})

describe("題を押した一覧", () => {
  it("題を押すと開いて探す欄にフォーカスし、どの行も選ばない。もう一度押すと閉じる", async () => {
    renderCard()

    await openMenu()

    expect(titleButton().getAttribute("aria-expanded")).toBe("true")
    await waitFor(() => {
      expect(document.activeElement).toBe(searchField())
    })
    expect(pickedHeadings()).toEqual([])

    fireEvent.click(titleButton())
    expect(menuShown()).toBe(false)
  })

  it("いまの行をカードの頭と同じ題で出し、並べなかった行の数を末尾に出す", async () => {
    renderCard()
    await openMenu()

    expect(within(rowOf(FIRST_REQUEST)).getByText("いま")).toBeTruthy()
    expect(screen.queryByText(OLD)).toBeNull()
    expect(screen.getByRole("button", { name: "ほかの 2 件" })).toBeTruthy()
  })

  it("ID がまだ無いあいだは、いまの行を選べない行で出す", async () => {
    renderCard({ session: INITIAL_SESSION_STATE.session, records: [], firstRequestText: undefined })
    await openMenu()

    fireEvent.click(within(rowOf("新しいセッション")).getByRole("gridcell"))

    expect(pickedHeadings()).toEqual([])
  })

  it("ほかの作業ツリーの行が、探す語で見つかる", async () => {
    renderCard()
    await openMenu()
    expect(screen.queryByText(ELSEWHERE)).toBeNull()

    fireEvent.change(searchField(), { target: { value: "fictional-other" } })

    expect(screen.getAllByRole("row").map((row) => row.getAttribute("aria-selected"))).toEqual([
      "false",
    ])
    expect(rowOf(ELSEWHERE).textContent).toContain("fictional-other")
  })

  it("↓ と ↑ で使用中の行を飛ばして選び、Enter で切り替えて閉じる", async () => {
    const { sent } = renderCard()
    await openMenu()

    fireEvent.keyDown(searchField(), { key: "Enter" })
    expect(menuShown()).toBe(true)
    fireEvent.keyDown(searchField(), { key: "ArrowDown" })
    expect(pickedHeadings()).toEqual([FIRST_REQUEST])
    fireEvent.keyDown(searchField(), { key: "ArrowDown" })
    expect(pickedHeadings()).toEqual([YESTERDAY])
    expect(searchField().getAttribute("aria-activedescendant")).toBe(rowOf(YESTERDAY).id)
    fireEvent.keyDown(searchField(), { key: "Enter" })

    expect(menuShown()).toBe(false)
    await waitFor(() => {
      expect(switched(sent)).toEqual([YESTERDAY_ID])
    })
  })

  it("選ぶ前の ↑ は、末尾の行を選ぶ", async () => {
    renderCard()
    await openMenu()

    fireEvent.keyDown(searchField(), { key: "ArrowUp" })

    expect(pickedHeadings()).toEqual([YESTERDAY])
  })

  it("行を押すと、閉じも切り替えもせずにまとめが開き、探す欄のキーがそのまま効く", async () => {
    const { sent } = renderCard()
    await openMenu()

    clickTimes(bodyOf(YESTERDAY), 1)
    expect(within(rowOf(YESTERDAY)).getByRole("button", { name: "7B に切り替える" })).toBeTruthy()
    expect(document.activeElement).toBe(searchField())
    clickTimes(bodyOf(FIRST_REQUEST), 1)
    expect(pickedHeadings()).toEqual([FIRST_REQUEST])
    expect(switched(sent)).toEqual([])

    fireEvent.keyDown(searchField(), { key: "ArrowDown" })
    expect(pickedHeadings()).toEqual([YESTERDAY])
    fireEvent.keyDown(searchField(), { key: "Enter" })
    await waitFor(() => {
      expect(switched(sent)).toEqual([YESTERDAY_ID])
    })
  })

  it("選んだ行をもう一度押すと、まとめを閉じる", async () => {
    renderCard()
    await openMenu()

    clickTimes(bodyOf(YESTERDAY), 1)
    clickTimes(bodyOf(YESTERDAY), 1)

    expect(pickedHeadings()).toEqual([])
    expect(menuShown()).toBe(true)
  })

  it("行の上で押し下げても、探す欄からフォーカスを移さない", async () => {
    renderCard()
    await openMenu()

    expect(fireEvent.mouseDown(bodyOf(YESTERDAY))).toBe(false)
  })

  it("続けて2回押すと、2回目が別の要素に当たっても、1回目に押した行へ切り替える", async () => {
    const { sent } = renderCard()
    await openMenu()
    clickTimes(bodyOf(FIRST_REQUEST), 1)

    clickTimes(bodyOf(YESTERDAY), 1)
    clickTimes(bodyOf(FIRST_REQUEST), 2)

    await waitFor(() => {
      expect(switched(sent)).toEqual([YESTERDAY_ID])
    })
    expect(menuShown()).toBe(false)
  })

  it("使用中の行は、1回押しても選ばず、2回押しても切り替えない", async () => {
    const { sent } = renderCard()
    await openMenu()

    clickTimes(bodyOf(OCCUPIED), 1)
    clickTimes(bodyOf(OCCUPIED), 2)

    expect(pickedHeadings()).toEqual([])
    expect(switched(sent)).toEqual([])
  })

  it("ターンの進行中は、2回押しても Enter でも切り替えず、まとめのボタンに理由を出す", async () => {
    const { sent } = renderCard({ turn: { kind: "running", startedAt: 0 } })
    await openMenu()

    clickTimes(bodyOf(YESTERDAY), 1)
    clickTimes(bodyOf(YESTERDAY), 2)
    fireEvent.keyDown(searchField(), { key: "Enter" })

    expect(menuShown()).toBe(true)
    expect(switched(sent)).toEqual([])
    expect(bodyOf(YESTERDAY).getAttribute("title")).toBe(FRAME_ERROR_REASON.sessionSwitchDuringTurn)
  })

  it("行のピンを続けて2回押しても、選びも切り替えもせず、送るのはピンだけ", async () => {
    const { sent } = renderCard()
    await openMenu()
    const pin = within(rowOf(YESTERDAY)).getByRole("button", { name: "ピン留めする" })

    clickTimes(pin, 1)
    clickTimes(pin, 2)

    await waitFor(() => {
      expect(sentTo(sent, "session.setSessionPin")).toHaveLength(2)
    })
    expect(pickedHeadings()).toEqual([])
    expect(switched(sent)).toEqual([])
  })

  it("鉛筆は選んだ行にだけ出て、押しても行を閉じない", async () => {
    renderCard()
    await openMenu()
    expect(screen.queryByRole("button", { name: "題を付け直す" })).toBeNull()

    startRename(YESTERDAY)

    expect(menuShown()).toBe(true)
    expect(rowOfTitleInput().getAttribute("aria-selected")).toBe("true")
  })

  it("題の入力欄の Esc は、入力欄だけを閉じる", async () => {
    renderCard()
    await openMenu()
    startRename(YESTERDAY)

    fireEvent.keyDown(titleInput(), { key: "Escape" })

    expect(screen.queryByRole("textbox", { name: "セッションの題" })).toBeNull()
    expect(pickedHeadings()).toEqual([YESTERDAY])
    expect(menuShown()).toBe(true)
  })

  it("いまのセッションの題を付け直すと、行とカードの頭の両方が替わる", async () => {
    const current = listed(CURRENT_ID, "架空の付けた題", 0)
    const { sent } = renderCard({ sessions: [current, ...LISTED_SESSIONS] })
    await openMenu()
    startRename(current.heading ?? "")

    fireEvent.change(titleInput(), { target: { value: "架空の新しい題" } })
    fireEvent.keyDown(titleInput(), { key: "Enter" })
    await waitFor(() => {
      expect(sentTo(sent, "session.renameSession")).toEqual([
        { procedure: "session.renameSession", sessionId: CURRENT_ID, title: "架空の新しい題" },
      ])
    })
    act(() => {
      advanceState({
        ...useSession.getState().state,
        sessions: [{ ...current, heading: "架空の新しい題" }, ...LISTED_SESSIONS],
      })
    })

    expect(rowOf("架空の新しい題").getAttribute("aria-selected")).toBe("true")
    expect(titleButton().textContent).toBe("架空の新しい題")
  })

  it("レポートだけの行は切り替わらず、選ぶとレポートを開くボタンが出て、押すと一覧を閉じて移る", async () => {
    const { sent } = renderCard({}, [REPORT_ONLY])
    await openMenu()
    fireEvent.change(searchField(), { target: { value: REPORT_ONLY.lastTaskName } })
    const body = await waitFor(() => bodyOf(REPORT_ONLY.lastTaskName))

    clickTimes(body, 1)
    clickTimes(body, 2)
    fireEvent.keyDown(searchField(), { key: "Enter" })
    expect(switched(sent)).toEqual([])
    expect(within(rowOf(REPORT_ONLY.lastTaskName)).getByText("会話の記録が一覧に無い")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "レポートを開く" }))

    expect(menuShown()).toBe(false)
    expect(window.location.hash).toContain(REPORT_ONLY.lastReportId)
  })

  it("画面が隠れると閉じ、戻っても開かない", async () => {
    const { show } = renderCard()
    await openMenu()

    show(false)
    show(true)

    expect(menuShown()).toBe(false)
    expect(useSessionSwitcherRequest.getState().surface.kind).toBe("closed")
  })

  it("「ほかの n 件」を押すと、一覧を閉じて切り替え画面を開く", async () => {
    renderCard()
    await openMenu()

    fireEvent.click(screen.getByRole("button", { name: "ほかの 2 件" }))

    expect(menuShown()).toBe(false)
    const { surface } = useSessionSwitcherRequest.getState()
    expect(surface.kind === "browser" && surface.opener === titleButton()).toBe(true)
  })
})
