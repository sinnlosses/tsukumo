// 帯の左上のラベルと、押すと開く切り替え画面（`docs/architecture/screen-design.md`「セッションのラベル」
// 「切り替え画面」）。操作の流れ（札を押す → ↓ → Enter）は E2E も守る。ここで見るのは
// E2E が凍らせた時計では見えない日の区切りと、送るコマンドの分かれ目。
//

import { ORPCError } from "@orpc/client"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactElement } from "react"
import { describe, expect, it } from "vitest"

import { useSessionSwitcherRequest } from "../../../../../../src/browser/stores/session-switcher-request.ts"
import { FRAME_ERROR_REASON } from "../../../../../../src/shared/frame-error-reason.ts"
import type { SessionReportListing } from "../../../../../../src/shared/session/session-report-index.ts"
import { checkedReportArchiveId } from "../../../../../fixture/report-archive.ts"
import { checkedSessionId } from "../../../../../fixture/session-id.ts"
import { goToHash } from "../../../../location-hash.ts"
import { rpcOutput, type RpcStubReply } from "../../../../rpc-fetch-stub.ts"
import type { SentCommand } from "../../../../session-store.ts"
import {
  callsOf,
  DAY_MS,
  findSessionRow,
  groupLabels,
  HOUR_MS,
  pressInSearch,
  renderNav,
  rowBody,
  rowTexts,
  searchBox,
  selectedRowText,
  session,
  sessionList,
  sessionRow,
  SESSIONS,
  switcherOpen,
  useSessionSwitcherHarness,
} from "../../../../session-switcher-harness.tsx"

useSessionSwitcherHarness("phone")

/** 一覧の3行目（コマンドだけの題に差し替えて使う）のレポートの索引。 */
const REPORTS = rpcOutput({
  kind: "listed",
  reports: [
    {
      sessionId: checkedSessionId("c3000000-0000"),
      standing: "listed",
      lastSavedAt: 0,
      taskIds: ["T-9", "T-7"],
      lastTaskName: "架空のタスクの題",
      lastReportId: checkedReportArchiveId("2026-01-10-090000-tool-1"),
      reportCount: 2,
    },
  ],
} satisfies SessionReportListing)

const COMMAND_TITLED = [
  ...SESSIONS.slice(0, 2),
  session("c3000000-0000", "/next-task", 5 * DAY_MS, {
    worktree: "fictional-other",
    inCurrentWorktree: false,
  }),
]

function bandTag(): HTMLElement {
  const [tag] = screen.getAllByRole("button", { name: /セッション FA。/u })
  if (tag === undefined) {
    throw new Error("札が無い")
  }
  return tag
}

function openByTag(): void {
  fireEvent.click(bandTag())
}

describe("セッションのラベルと切り替え画面", () => {
  it("押せるのは短縮IDだけで、部屋の名前はボタンの外に出る", () => {
    renderNav({})
    const tag = bandTag()

    expect(tag.textContent).toBe("FA")
    const description = document.getElementById(tag.getAttribute("aria-describedby") ?? "")
    expect(description?.textContent).toContain("セッション FA")
  })

  it("一覧は日ごとに分かれ、いまの行に「いま」が付く", () => {
    renderNav({})
    openByTag()

    expect(groupLabels()).toEqual(["今日", "昨日", expect.stringMatching(/^(\d{4}\/)?\d+\/\d+$/u)])
    expect(sessionRow(/架空のいまの作業/u).textContent).toContain("いま")
  })

  it("ピンの行だけ「ピンを外す」になり、ピン留めの群は作らない", () => {
    const [now, yesterday, earlier] = SESSIONS
    const pin = { pinnedAt: earlier.lastModified, expiresAt: earlier.lastModified + 30 * DAY_MS }
    renderNav({ sessions: [now, yesterday, { ...earlier, pin }] })
    openByTag()

    expect(groupLabels()).toHaveLength(3)
    expect(groupLabels()).not.toContain("ピン留め")
    expect(
      within(sessionRow(/架空の古い作業/u)).getByRole("button", { name: "ピンを外す" }),
    ).toBeDefined()
    expect(within(sessionList()).getAllByRole("button", { name: "ピンを外す" })).toHaveLength(1)
  })

  it("どの行にも作業ツリーの名前が付き、作業ツリーの軸では見出しだけに出る", () => {
    renderNav({})
    openByTag()
    expect(within(sessionList()).getAllByText("fictional-tree")).toHaveLength(SESSIONS.length)

    fireEvent.click(screen.getByRole("radio", { name: "作業ツリー" }))

    expect(groupLabels()).toEqual(["fictional-tree"])
    expect(rowTexts().join("")).not.toContain("fictional-tree")
  })

  it("Safari が変換の確定で送る Enter（keyCode 229）では切り替えない", () => {
    const sent: SentCommand[] = []
    renderNav({}, { spy: (command) => sent.push(command) })
    openByTag()

    fireEvent.keyDown(searchBox(), { key: "n", ctrlKey: true })
    fireEvent.keyDown(searchBox(), { key: "Enter", isComposing: false, keyCode: 229 })

    expect(sent).toEqual([])
    expect(switcherOpen()).toBe(true)
  })

  it("Ctrl+N で下の行を選び Enter で switchSession を送り、閉じる", () => {
    const sent: SentCommand[] = []
    renderNav({}, { spy: (command) => sent.push(command) })
    openByTag()

    fireEvent.keyDown(searchBox(), { key: "n", ctrlKey: true })
    pressInSearch("Enter")

    expect(sent).toEqual([{ procedure: "session.switchSession", sessionId: "c3000000-0000" }])
    expect(switcherOpen()).toBe(false)
  })

  it.each([
    ["↑", { key: "ArrowUp" }],
    ["Ctrl+P", { key: "p", ctrlKey: true }],
  ])("%s でいま出しているセッションを選んで Enter しても送らない", (_name, key) => {
    const sent: SentCommand[] = []
    renderNav({}, { spy: (command) => sent.push(command) })
    openByTag()

    fireEvent.keyDown(searchBox(), key)
    pressInSearch("Enter")

    expect(sent).toEqual([])
  })

  it("索引が届くと、コマンドだけの題がタスクの題に替わり、タスクの番号が全部出る。届くまでは手元の一覧を出す", async () => {
    renderNav({ sessions: COMMAND_TITLED }, { answers: { "sessionReport/list": REPORTS } })
    openByTag()

    expect(rowTexts()).toEqual([
      expect.stringContaining("架空のいまの作業"),
      expect.stringContaining("架空の昨日の作業"),
      expect.stringContaining("/next-task"),
    ])

    const row = await findSessionRow(/架空のタスクの題/u)
    expect(within(row).getByText("T-9")).toBeDefined()
    expect(within(row).getByText("T-7")).toBeDefined()
    expect(row.textContent).not.toContain("/next-task")
  })

  it("開き直すと索引を読み直し、読み直しのあいだは前の応答で描く", async () => {
    let reply: RpcStubReply = REPORTS
    renderNav({ sessions: COMMAND_TITLED }, { answers: { "sessionReport/list": () => reply } })
    openByTag()
    await findSessionRow(/架空のタスクの題/u)

    fireEvent.keyDown(document, { key: "Escape" })
    reply = { kind: "pending" }
    openByTag()

    expect(sessionRow(/架空のタスクの題/u)).toBeDefined()
    await waitFor(() => {
      expect(callsOf("sessionReport/list")).toHaveLength(2)
    })
  })

  it("同じ題の行があるときだけ、短縮IDを添える", () => {
    renderNav({
      sessions: [
        session("fa000000-0000", "架空のいまの作業", 0),
        session("7b000000-0000", "架空の同じ題", HOUR_MS),
        session("c3000000-0000", "架空の同じ題", 5 * DAY_MS),
      ],
    })
    openByTag()

    const list = within(sessionList())
    expect(list.queryByText("FA")).toBeNull()
    expect(list.getByText("7B")).toBeDefined()
    expect(list.getByText("C3")).toBeDefined()
  })

  it("残り7日以下のピンの行だけ、2段目の末尾に消えるまでの日数を出す", () => {
    const now = Temporal.Now.instant().epochMilliseconds
    const [current, yesterday, earlier] = SESSIONS
    renderNav({
      sessions: [
        current,
        { ...yesterday, pin: { pinnedAt: now, expiresAt: now + 20 * DAY_MS } },
        { ...earlier, pin: { pinnedAt: now, expiresAt: now + 2.5 * DAY_MS } },
      ],
    })
    openByTag()

    expect(rowTexts()).toEqual([
      expect.not.stringContaining("消える"),
      expect.not.stringContaining("消える"),
      expect.stringMatching(/あと 3 日で消える$/u),
    ])
  })

  it.each([
    ["短縮ID", "c3"],
    ["題", "タスクの題"],
    ["タスクの番号", "t-7"],
    ["作業ツリー名", "fictional-other"],
  ])("探す欄は%sで絞る", async (_name, query) => {
    renderNav({ sessions: COMMAND_TITLED }, { answers: { "sessionReport/list": REPORTS } })
    openByTag()
    await findSessionRow(/架空のタスクの題/u)

    expect(searchBox().getAttribute("placeholder")).toBe("ID・題・タスク番号・作業ツリー名で探す")
    fireEvent.change(searchBox(), { target: { value: query } })

    expect(rowTexts()).toEqual([expect.stringContaining("架空のタスクの題")])
  })

  it("探す欄は字の分解の違いと全角・半角の違いを畳んで当てる", () => {
    renderNav({
      sessions: [
        session("fa000000-0000", "架空のいまの作業", 0),
        session("7b000000-0000", "café の題", DAY_MS),
      ],
    })
    openByTag()

    fireEvent.change(searchBox(), { target: { value: "café" } })
    expect(rowTexts()).toEqual([expect.stringContaining("の題")])

    fireEvent.change(searchBox(), { target: { value: "７ｂ" } })
    expect(rowTexts()).toEqual([expect.stringContaining("の題")])
  })

  it("「＋ 新しいセッション」で startNewSession を送る。ターン中は押せない", () => {
    const sent: SentCommand[] = []
    renderNav({}, { spy: (command) => sent.push(command) })
    openByTag()
    fireEvent.click(screen.getByRole("button", { name: "＋ 新しいセッション" }))
    expect(sent).toEqual([{ procedure: "session.startNewSession" }])

    cleanup()
    renderNav({ turn: { kind: "running", startedAt: 0 } })
    openByTag()
    expect(
      screen.getByRole("button", { name: "＋ 新しいセッション" }).getAttribute("aria-disabled"),
    ).toBe("true")
  })

  it("別のウィンドウで使用中の行は「別のウィンドウで使用中」と出て選べず、選びも ↑↓ も飛ばす。いまの行は使用中にしない", async () => {
    const sent: SentCommand[] = []
    renderNav(
      {},
      {
        spy: (command) => sent.push(command),
        answers: { "sessionClaim/occupied": rpcOutput(["fa000000-0000", "7b000000-0000"]) },
      },
    )
    openByTag()

    const occupiedRow = sessionRow(/架空の昨日の作業/u)
    await within(occupiedRow).findByText("別のウィンドウで使用中")
    expect(rowBody(occupiedRow).getAttribute("aria-disabled")).toBe("true")
    expect(occupiedRow.getAttribute("aria-disabled")).toBeNull()
    expect(sessionRow(/架空のいまの作業/u).textContent).not.toContain("別のウィンドウで使用中")
    expect(selectedRowText()).toContain("架空の古い作業")

    pressInSearch("ArrowUp")
    expect(selectedRowText()).toContain("架空のいまの作業")

    fireEvent.click(rowBody(occupiedRow))
    fireEvent.doubleClick(rowBody(occupiedRow))
    expect(occupiedRow.getAttribute("aria-selected")).toBe("false")
    expect(sent).toEqual([])
  })

  it("開いたまま戻る・進むで画面が替わると閉じる", () => {
    renderNav({})
    openByTag()

    goToHash("#achievement")

    expect(switcherOpen()).toBe(false)
  })

  it("選んだ先が起こす直前に使用中と分かって断られたら、切り替え画面を開き直す", async () => {
    renderNav(
      {},
      {
        spy: (command) =>
          command.procedure === "session.switchSession"
            ? Promise.reject(
                new ORPCError("REFUSED", { data: { reason: FRAME_ERROR_REASON.sessionOccupied } }),
              )
            : undefined,
      },
    )
    openByTag()

    pressInSearch("Enter")
    expect(switcherOpen()).toBe(false)

    await waitFor(() => {
      expect(switcherOpen()).toBe(true)
    })
  })
})

describe("切り替え画面を閉じたときのフォーカスの戻り先", () => {
  /** 帯の札のほかの入口（始め方の一覧の「前のやり取りを見る」など）の代わり。 */
  function OtherOpener(): ReactElement {
    const openSwitcher = useSessionSwitcherRequest((state) => state.openSwitcher)
    return (
      <button
        type="button"
        onClick={() => {
          openSwitcher(0)
        }}
      >
        架空の口
      </button>
    )
  }

  function openFrom(opener: HTMLElement): void {
    opener.focus()
    fireEvent.click(opener)
    expect(switcherOpen()).toBe(true)
  }

  function closeByEsc(): void {
    fireEvent.keyDown(document, { key: "Escape" })
    expect(switcherOpen()).toBe(false)
  }

  it("札で開いて Esc で閉じると札へ戻る", async () => {
    renderNav({})
    const tag = bandTag()

    openFrom(tag)
    closeByEsc()

    await waitFor(() => {
      expect(document.activeElement).toBe(tag)
    })
  })

  it("札のほかの口で開いて閉じると、その口へ戻る", async () => {
    renderNav({})
    render(<OtherOpener />)
    const opener = screen.getByRole("button", { name: "架空の口" })

    openFrom(opener)
    closeByEsc()

    await waitFor(() => {
      expect(document.activeElement).toBe(opener)
    })
  })

  it("開いた口が閉じる前に外れていれば札へ戻る", async () => {
    renderNav({})
    const { unmount } = render(<OtherOpener />)

    openFrom(screen.getByRole("button", { name: "架空の口" }))
    unmount()
    closeByEsc()

    await waitFor(() => {
      expect(document.activeElement).toBe(bandTag())
    })
  })

  it("どこにもフォーカスが無いまま開いて（⌘J）閉じると札へ戻る", async () => {
    renderNav({})

    act(() => {
      useSessionSwitcherRequest.getState().openSwitcher(0)
    })
    expect(switcherOpen()).toBe(true)
    closeByEsc()

    await waitFor(() => {
      expect(document.activeElement).toBe(bandTag())
    })
  })
})
