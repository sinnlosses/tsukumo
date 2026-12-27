// 帯の左上のラベルと、押すと開く切り替え画面（`docs/architecture/screen-design.md`「セッションのラベル」
// 「切り替え画面」）。操作の流れ（札を押す → ↓ → Enter）は E2E も守る。ここで見るのは
// E2E が凍らせた時計では見えない日の区切りと、送るコマンドの分かれ目。
//

import { ORPCError } from "@orpc/client"
import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ScreenNav } from "../../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import { useNavDrawer } from "../../../../../../src/browser/stores/nav-drawer.ts"
import { useSessionSwitcherRequest } from "../../../../../../src/browser/stores/session-switcher-request.ts"
import { FRAME_ERROR_REASON } from "../../../../../../src/shared/frame-error-reason.ts"
import type { SessionChoice } from "../../../../../../src/shared/session/session-choice.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../src/shared/session/session-state.ts"
import { setPageUrl } from "../../../../../dom-setup.ts"
import { checkedSessionId } from "../../../../../fixture/session-id.ts"
import { goToHash } from "../../../../location-hash.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../../nav-drawer-slot.tsx"
import { stubPhoneWidth } from "../../../../phone-width.ts"
import { createTestQueryClient } from "../../../../query-client.tsx"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../../../rpc-fetch-stub.ts"
import { type CommandSpy, putSession, type SentCommand } from "../../../../session-store.ts"

let fetchStub: RpcFetchStub | undefined = undefined

beforeEach(() => {
  stubPhoneWidth(true)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useNavDrawer.setState(useNavDrawer.getInitialState(), true)
  useSessionSwitcherRequest.setState(useSessionSwitcherRequest.getInitialState(), true)
  fetchStub?.restore()
  fetchStub = undefined
  setPageUrl("http://127.0.0.1/")
})

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS

function session(sessionId: string, heading: string, ageMs: number): SessionChoice {
  const lastModified = Temporal.Now.instant().epochMilliseconds - ageMs
  return {
    markNumber: 1,
    sessionId: checkedSessionId(sessionId),
    lastModified,
    startedAt: lastModified - HOUR_MS,
    heading,
    worktree: "fictional-tree",
    inCurrentWorktree: true,
  }
}

const SESSIONS: readonly SessionChoice[] = [
  session("fa000000-0000", "架空のいまの作業", 0),
  session("7b000000-0000", "架空の昨日の作業 課題101", DAY_MS),
  session("c3000000-0000", "架空の古い作業", 5 * DAY_MS),
]

function renderNav(
  state: Partial<SessionState>,
  spy: CommandSpy = () => {},
  occupied: readonly string[] = [],
): void {
  setPageUrl("http://127.0.0.1:7327/")
  fetchStub = stubRpcFetch((call) => {
    if (call.procedure === "repository/projectName") {
      return rpcOutput("fictional-project")
    }
    if (call.procedure === "sessionClaim/occupied") {
      return rpcOutput(occupied)
    }
    return rpcOutput({
      kind: "known",
      requestCount: 4,
      summary: "架空の要約の一段落目。",
      remaining: "架空の残り。",
      lastLine: "架空の締めのセリフ",
    })
  })
  putSession(
    {
      ...INITIAL_SESSION_STATE,
      session: { kind: "identified", sessionId: checkedSessionId("fa000000-0000") },
      sessions: SESSIONS,
      ...state,
    },
    spy,
  )
  const client = createTestQueryClient()
  render(
    <QueryClientProvider client={client}>
      <ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />
    </QueryClientProvider>,
  )
}

function switcherOpen(): boolean {
  return (
    screen.queryByRole("dialog", { name: "セッションを切り替える" })?.hasAttribute("open") === true
  )
}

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

/** 切り替え画面の一覧（帯の `<select>` の選択肢と混ざらないよう、ここに絞って引く）。 */
function sessionList(): HTMLElement {
  return screen.getByRole("listbox", { name: "セッション" })
}

function searchBox(): HTMLElement {
  return screen.getByRole("combobox", { name: "セッションを探す" })
}

describe("セッションのラベルと切り替え画面", () => {
  it("押せるのは短縮IDだけで、部屋の名前はボタンの外に出る", () => {
    renderNav({})
    const tag = bandTag()

    expect(tag.textContent).toBe("FA")
    const description = document.getElementById(tag.getAttribute("aria-describedby") ?? "")
    expect(description?.textContent).toContain("セッション FA")
  })

  it("札で開くと、選んでいるセッションの要約・残り・最後のひとことが右の欄に出る", async () => {
    renderNav({})
    openByTag()

    expect(
      (await screen.findByText("架空の要約の一段落目。")).getAttribute("data-remaining"),
    ).toBeNull()
    expect((await screen.findByText("残り：架空の残り。")).getAttribute("data-remaining")).toBe(
      "true",
    )
    expect(await screen.findByText(/架空の締めのセリフ/u)).toBeDefined()
  })

  it("一覧は今日・昨日・それより前に分かれ、いまの行に「いま」が付く", () => {
    renderNav({})
    openByTag()

    const groups = within(sessionList())
      .getAllByRole("group")
      .map((group) => group.getAttribute("aria-label"))
    expect(groups).toEqual(["今日", "昨日", "それより前"])
    const current = within(sessionList()).getByRole("option", { name: /架空のいまの作業/u })
    expect(current.textContent).toContain("いま")
  })

  it("ピンの行にだけピンの印が付き、ピン留めの群は作らない", () => {
    const [now, yesterday, earlier] = SESSIONS
    if (now === undefined || yesterday === undefined || earlier === undefined) {
      throw new Error("架空の一覧が足りない")
    }
    const pin = { pinnedAt: earlier.lastModified, expiresAt: earlier.lastModified + 30 * DAY_MS }
    renderNav({ sessions: [now, yesterday, { ...earlier, pin }] })
    openByTag()

    const list = within(sessionList())
    expect(list.getAllByRole("group").map((group) => group.getAttribute("aria-label"))).toEqual([
      "今日",
      "昨日",
      "それより前",
    ])
    expect(
      within(list.getByRole("option", { name: /架空の古い作業/u })).queryByRole("img", {
        name: "ピン留め",
      }),
    ).not.toBeNull()
    expect(list.getAllByRole("img", { name: "ピン留め" })).toHaveLength(1)
  })

  it("作業ツリーが1つだけなら塊の見出しは出ないが、どの行にも作業ツリーの名前が付く", () => {
    renderNav({})
    openByTag()

    expect(within(sessionList()).queryByText("この作業ツリー")).toBeNull()
    expect(within(sessionList()).getAllByText("fictional-tree")).toHaveLength(SESSIONS.length)
  })

  it("ほかの作業ツリーの行があると、塊の見出しが出る。各行に作業ツリーの名前が付き、↓ の順は描く順", () => {
    renderNav({
      sessions: [
        ...SESSIONS,
        {
          ...session("e1000000-0000", "架空の別の作業ツリーの作業", HOUR_MS),
          worktree: "fictional-other",
          inCurrentWorktree: false,
        },
      ],
    })
    openByTag()

    const list = within(sessionList())
    expect(
      list
        .getAllByRole("group")
        .filter((group) => group.getAttribute("aria-label")?.includes("作業ツリー"))
        .map((group) => group.getAttribute("aria-label")),
    ).toEqual(["この作業ツリー", "ほかの作業ツリー"])
    expect(list.getByRole("option", { name: /別の作業ツリーの作業/u }).textContent).toContain(
      "fictional-other",
    )
    expect(list.getByRole("option", { name: /架空のいまの作業/u }).textContent).toContain(
      "fictional-tree",
    )

    fireEvent.keyDown(searchBox(), { key: "ArrowDown" })
    expect(selectedHeading()).toContain("架空の古い作業")
    fireEvent.keyDown(searchBox(), { key: "ArrowDown" })
    expect(selectedHeading()).toContain("架空の別の作業ツリーの作業")
  })

  it("Safari が変換の確定で送る Enter（keyCode 229）では切り替えない", () => {
    const sent: SentCommand[] = []
    renderNav({}, (command) => sent.push(command))
    openByTag()

    fireEvent.keyDown(searchBox(), { key: "n", ctrlKey: true })
    fireEvent.keyDown(searchBox(), { key: "Enter", isComposing: false, keyCode: 229 })

    expect(sent).toEqual([])
    expect(switcherOpen()).toBe(true)
  })

  it("Ctrl+N で下の行を選び Enter で switchSession を送り、閉じる", () => {
    const sent: SentCommand[] = []
    renderNav({}, (command) => sent.push(command))
    openByTag()

    fireEvent.keyDown(searchBox(), { key: "n", ctrlKey: true })
    fireEvent.keyDown(searchBox(), { key: "Enter" })

    expect(sent).toEqual([{ procedure: "session.switchSession", sessionId: "c3000000-0000" }])
    expect(switcherOpen()).toBe(false)
  })

  it.each([
    ["↑", { key: "ArrowUp" }],
    ["Ctrl+P", { key: "p", ctrlKey: true }],
  ])("%s でいま出しているセッションを選んで Enter しても送らない", (_name, key) => {
    const sent: SentCommand[] = []
    renderNav({}, (command) => sent.push(command))
    openByTag()

    fireEvent.keyDown(searchBox(), key)
    fireEvent.keyDown(searchBox(), { key: "Enter" })

    expect(sent).toEqual([])
  })

  it("探す欄は短縮IDと見出し（に書かれた番号）で絞る", () => {
    renderNav({})
    openByTag()

    fireEvent.change(searchBox(), { target: { value: "c3" } })
    expect(
      within(sessionList())
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([expect.stringContaining("架空の古い作業")])

    fireEvent.change(searchBox(), { target: { value: "課題101" } })
    expect(
      within(sessionList())
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([expect.stringContaining("架空の昨日の作業")])
  })

  it("探す欄は字の分解の違いと全角・半角の違いを畳んで当てる", () => {
    renderNav({
      sessions: [
        session("fa000000-0000", "架空のいまの作業", 0),
        session("7b000000-0000", "café の題", DAY_MS),
      ],
    })
    openByTag()

    fireEvent.change(searchBox(), { target: { value: "café" } })
    expect(
      within(sessionList())
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([expect.stringContaining("の題")])

    fireEvent.change(searchBox(), { target: { value: "７ｂ" } })
    expect(
      within(sessionList())
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([expect.stringContaining("の題")])
  })

  it("「＋ 新しいセッション」で startNewSession を送る。ターン中は押せない", () => {
    const sent: SentCommand[] = []
    renderNav({}, (command) => sent.push(command))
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
    renderNav({}, (command) => sent.push(command), ["fa000000-0000", "7b000000-0000"])
    openByTag()

    const occupiedRow = within(sessionList()).getByRole("option", { name: /架空の昨日の作業/u })
    await within(occupiedRow).findByText("別のウィンドウで使用中")
    expect(occupiedRow.getAttribute("aria-disabled")).toBe("true")
    const current = within(sessionList()).getByRole("option", { name: /架空のいまの作業/u })
    expect(current.textContent).not.toContain("別のウィンドウで使用中")
    expect(selectedHeading()).toContain("架空の古い作業")

    fireEvent.keyDown(searchBox(), { key: "ArrowUp" })
    expect(selectedHeading()).toContain("架空のいまの作業")

    fireEvent.click(occupiedRow)
    fireEvent.doubleClick(occupiedRow)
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
    renderNav({}, (command) =>
      command.procedure === "session.switchSession"
        ? Promise.reject(
            new ORPCError("REFUSED", { data: { reason: FRAME_ERROR_REASON.sessionOccupied } }),
          )
        : undefined,
    )
    openByTag()

    fireEvent.keyDown(searchBox(), { key: "Enter" })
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

/** 一覧で選んでいる行の字。 */
function selectedHeading(): string {
  return (
    within(sessionList())
      .getAllByRole("option")
      .find((option) => option.getAttribute("aria-selected") === "true")?.textContent ?? ""
  )
}
