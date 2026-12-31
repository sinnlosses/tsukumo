import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Welcome } from "../../../../../../../src/browser/components/page/conversation/components/main-view/welcome.tsx"
import { useSessionSwitcherRequest } from "../../../../../../../src/browser/stores/session-switcher-request.ts"
import { useSession } from "../../../../../../../src/browser/stores/session.ts"
import type { TaskSummaryItem } from "../../../../../../../src/shared/repository/task-summary.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../src/shared/session/session-state.ts"
import { checkedSessionId } from "../../../../../../fixture/session-id.ts"
import { createTestQueryClient } from "../../../../../query-client.tsx"
import { advanceState, type CommandSpy, putSession } from "../../../../../session-store.ts"

afterEach(() => {
  cleanup()
  useSessionSwitcherRequest.setState(useSessionSwitcherRequest.getInitialState(), true)
})

// ラベルは句ごとの要素に分かれていて、jsdom は要素の境目に空白を挟んで名前を作る。
const PREVIOUS_LABEL = /前のやり取り\s*を見る/

const READY_TASK: TaskSummaryItem = {
  id: "X-1",
  summary: "架空のタスク",
  status: { kind: "known", status: "todo" },
  dependencies: [],
  waitingFor: [],
  labels: [],
  difficulty: undefined,
  loopable: undefined,
  importance: "normal",
  urgency: "normal",
  body: "",
  location: { kind: "none" },
  createdAtEpochMilliseconds: 0,
}

/** 着手できるタスクが1件と、いまのセッションの前のセッションが1件ある帳面。 */
const FILLED: Partial<SessionState> = {
  tasks: { kind: "known", items: [READY_TASK], omittedClosedCount: 0 },
  sessions: [
    {
      markNumber: 1,
      sessionId: checkedSessionId("fake-previous"),
      lastModified: 0,
      startedAt: 0,
      heading: "架空の前のやり取り",
      worktree: "fictional-tree",
      inCurrentWorktree: true,
    },
  ],
}

function renderWelcome(overrides: Partial<SessionState>, spy: CommandSpy = () => {}): void {
  putSession({ ...INITIAL_SESSION_STATE, ...overrides }, spy)
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <Welcome />
    </QueryClientProvider>,
  )
}

/** 確認を開いたあとに姿が進んだのと同じに、いまの姿へ `patch` を重ねる。 */
function advance(patch: Partial<SessionState>): void {
  act(() => {
    advanceState({ ...useSession.getState().state, ...patch })
  })
}

describe("Welcome（キーで始める）", () => {
  it("フォーカスが入力欄の外にあるとき、キー 1 で先頭の札の確認が開き、文面を見せて「頼む」で送る", () => {
    const calls: unknown[] = []
    renderWelcome(FILLED, (command) => calls.push(command))

    fireEvent.keyDown(document.body, { key: "1" })

    expect(calls).toEqual([])
    const dialog = screen.getByRole("dialog", { name: "タスクの実行" })
    expect(dialog.textContent).toContain("タスク X-1 を進めて。 が実行されます。")
    fireEvent.click(within(dialog).getByRole("button", { name: "頼む" }))

    expect(calls).toEqual([
      { procedure: "session.prompt", text: "タスク X-1 を進めて。", images: [] },
      { procedure: "diagnostic.reportRecommendationPressed", kind: "task" },
    ])
  })

  it("タスクの札の確認を開いたあと対象が済みに変わると、理由を出して「頼む」を出さない", () => {
    const calls: unknown[] = []
    renderWelcome(FILLED, (command) => calls.push(command))

    fireEvent.keyDown(document.body, { key: "1" })
    advance({
      tasks: {
        kind: "known",
        items: [{ ...READY_TASK, status: { kind: "known", status: "done" } }],
        omittedClosedCount: 0,
      },
    })

    const dialog = screen.getByRole("dialog", { name: "タスクの実行" })
    expect(dialog.textContent).toContain("X-1 は済んだので送れない。")
    expect(within(dialog).queryByRole("button", { name: "頼む" })).toBeNull()
    expect(calls).toEqual([])
  })

  it("タスクの札の確認を開いたあとターンが始まると、理由を出して「頼む」を出さない", () => {
    const calls: unknown[] = []
    renderWelcome(FILLED, (command) => calls.push(command))

    fireEvent.keyDown(document.body, { key: "1" })
    advance({ turn: { kind: "running", startedAt: 0 } })

    const dialog = screen.getByRole("dialog", { name: "タスクの実行" })
    expect(dialog.textContent).toContain("いまターンが動いているので送れない。")
    expect(within(dialog).queryByRole("button", { name: "頼む" })).toBeNull()
    expect(calls).toEqual([])
  })

  it("入力欄の中のキーは字になるだけで、札は始まらない", () => {
    const calls: unknown[] = []
    renderWelcome(FILLED, (command) => calls.push(command))
    const textArea = document.createElement("textarea")
    document.body.append(textArea)

    fireEvent.keyDown(textArea, { key: "1" })

    expect(calls).toEqual([])
    textArea.remove()
  })
})

describe("Welcome（ほかの始め方）", () => {
  it("「前のやり取りを見る」で切り替え画面を開く", () => {
    renderWelcome(FILLED)

    fireEvent.click(screen.getByRole("button", { name: PREVIOUS_LABEL }))

    expect(useSessionSwitcherRequest.getState().surface.kind).toBe("browser")
  })

  it("別の作業ツリーの行しか無いときは、前回の続きの札は出ないが「前のやり取りを見る」は出る", () => {
    const [previous] = FILLED.sessions ?? []
    renderWelcome({
      tasks: { kind: "known", items: [], omittedClosedCount: 0 },
      sessions: previous === undefined ? [] : [{ ...previous, inCurrentWorktree: false }],
    })

    expect(document.body.querySelector("ul")).toBeNull()
    expect(screen.getByRole("button", { name: PREVIOUS_LABEL })).toBeTruthy()
  })

  it("空の帳面（タスク0件・続き無し）では札が出ず、「自分で書く」だけが大きく出て、前のやり取りの口も無い", () => {
    renderWelcome({ tasks: { kind: "known", items: [], omittedClosedCount: 0 } })

    expect(document.body.querySelector("ul")).toBeNull()
    expect(
      screen.getByRole("button", { name: /自分で書く/ }).closest(".others-large"),
    ).not.toBeNull()
    expect(screen.queryByRole("button", { name: PREVIOUS_LABEL })).toBeNull()
  })
})
