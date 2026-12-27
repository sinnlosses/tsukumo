import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { TaskBoard } from "../../../../src/browser/features/task-board/task-board.tsx"
import { useSideSheet } from "../../../../src/browser/stores/side-sheet.ts"
import { tabbableIn } from "../../../../src/browser/utils/tab-order.ts"
import { FRAME_ERROR_REASON } from "../../../../src/shared/frame-error-reason.ts"
import type { TaskSummaryItem } from "../../../../src/shared/repository/task-summary.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../src/shared/session/session-state.ts"
import { fakeTaskItem, knownTaskSummary } from "../../../fixture/session-state.ts"
import { queryClientWrapper } from "../../query-client.tsx"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../rpc-fetch-stub.ts"
import { type CommandSpy, putSession } from "../../session-store.ts"
import { TaskList, TaskListBesideSheet, sheet } from "./task-list-harness.tsx"

// サイドシートのドラフトの分類の場面と、まとめて頼む流れ。
// フィクスチャはすべて手で書いた架空のタスク。

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  fetchStub?.restore()
  fetchStub = undefined
  cleanup()
  useSideSheet.setState(useSideSheet.getInitialState(), true)
})

const RUNNING_TURN: Partial<SessionState> = { turn: { kind: "running", startedAt: 0 } }

function taskOf(id: string, word: "todo" | "draft"): TaskSummaryItem {
  return fakeTaskItem(id, {
    summary: `架空の ${id}`,
    status: word,
    body: "## 目的\n\n架空の本文の頭",
  })
}

const TASKS = [
  taskOf("X-002", "todo"),
  taskOf("X-004", "draft"),
  taskOf("X-005", "draft"),
  taskOf("X-006", "draft"),
]

function renderSort(spy: CommandSpy = () => {}, overrides: Partial<SessionState> = {}): void {
  putSession({ ...INITIAL_SESSION_STATE, tasks: knownTaskSummary(TASKS), ...overrides }, spy)
  render(<TaskList tasks={knownTaskSummary(TASKS)} />, { wrapper: queryClientWrapper() })
  fireEvent.click(screen.getByRole("button", { name: /仕分ける/ }))
}

function collectInto(sent: unknown[]): CommandSpy {
  return (command) => {
    sent.push(command)
  }
}

function confirmDialog(): Element | null {
  return document.querySelector('dialog[aria-label="タスクの実行"]')
}

function confirmDialogElement(): HTMLElement {
  const dialog = confirmDialog()
  if (!(dialog instanceof HTMLElement)) {
    throw new Error("確認が開いているはず")
  }
  return dialog
}

function chooseSort(taskId: string, label: string): void {
  const group = screen.getByRole("radiogroup", { name: `${taskId} の仕分け` })
  fireEvent.click(within(group).getByRole("radio", { name: new RegExp(label) }))
}

function isLater(taskId: string): boolean {
  const group = screen.getByRole("radiogroup", { name: `${taskId} の仕分け` })
  return (
    within(group)
      .getByRole("radio", { name: /あとで/ })
      .getAttribute("aria-checked") === "true"
  )
}

describe("ドラフトの分類（サイドシート）", () => {
  it("ドラフトの全件が札で並び、既定は「あとで」。選びが無いうちは頼む口が押せない", () => {
    renderSort()
    expect(sheet()?.textContent).toContain("ドラフトを仕分ける")
    expect(screen.getAllByRole("radiogroup")).toHaveLength(3)
    expect(sheet()?.textContent).toContain("架空の本文の頭")
    expect(screen.getAllByTitle(/^\d+\/\d+ \d\d:\d\d に登録$/)).toHaveLength(3)
    expect(isLater("X-004")).toBe(true)
    expect(sheet()?.textContent).toContain("あとで 3 件")
    expect(screen.getByRole("button", { name: "頼む" }).getAttribute("aria-disabled")).toBe("true")
  })

  it("受付から来た札だけ、頭に「受付」を、本文の頭に依頼の文を出す", async () => {
    fetchStub = stubRpcFetch(() => rpcOutput({ kind: "known", text: "架空の依頼の文" }))
    const tasks = knownTaskSummary([
      { ...taskOf("X-004", "draft"), fromIntake: true },
      taskOf("X-005", "draft"),
    ])
    putSession({ ...INITIAL_SESSION_STATE, tasks })
    render(<TaskList tasks={tasks} />, { wrapper: queryClientWrapper() })
    fireEvent.click(screen.getByRole("button", { name: /仕分ける/ }))

    const marked = screen
      .getAllByTitle(/に登録$/)
      .map((time) => time.parentElement?.textContent.startsWith("受付"))
    expect(marked).toEqual([true, false])
    expect(await screen.findByText(/^「架空の依頼の文」/)).toHaveProperty(
      "textContent",
      "「架空の依頼の文」架空の本文の頭",
    )
    expect(fetchStub.calls().map((call) => [call.procedure, call.input])).toEqual([
      ["repository/intakeRequest", { taskId: "X-004" }],
    ])
  })

  it("計画と却下を選ぶと、口の語に件数が出て、あとでの件数が減る", () => {
    renderSort()
    chooseSort("X-004", "計画")
    chooseSort("X-005", "却下")

    expect(screen.getByRole("button", { name: "計画 1・却下 1 を頼む" })).toBeDefined()
    expect(sheet()?.textContent).toContain("あとで 1 件")
  })

  it("却下を選んだ札にだけ理由の欄が出る", () => {
    renderSort()
    expect(screen.queryByLabelText("却下の理由")).toBeNull()

    chooseSort("X-005", "却下")
    expect(screen.getAllByLabelText("却下の理由")).toHaveLength(1)
    chooseSort("X-005", "あとで")
    expect(screen.queryByLabelText("却下の理由")).toBeNull()
  })

  it("「仕分けを戻す」で全部あとでに戻る", () => {
    renderSort()
    chooseSort("X-004", "計画")
    fireEvent.click(screen.getByRole("button", { name: "仕分けを戻す" }))

    expect(isLater("X-004")).toBe(true)
    expect(screen.queryByRole("button", { name: "仕分けを戻す" })).toBeNull()
  })

  it("口は確認を開き、仕分けるで1通を送って閉じる。あとでの行は文面に入らない", () => {
    const sent: unknown[] = []
    renderSort(collectInto(sent))
    chooseSort("X-004", "計画")
    chooseSort("X-005", "却下")
    fireEvent.change(screen.getByLabelText("却下の理由"), { target: { value: "重複" } })

    fireEvent.click(screen.getByRole("button", { name: "計画 1・却下 1 を頼む" }))
    expect(confirmDialog()?.textContent).toContain("ドラフト 2 件を仕分けますか")
    fireEvent.click(within(confirmDialogElement()).getByRole("button", { name: "仕分ける" }))

    expect(sent).toEqual([
      {
        procedure: "session.prompt",
        text: "/plan-tasks ドラフトを仕分けた。計画（承認済み）: X-004。却下: X-005（重複）",
        images: [],
      },
    ])
    expect(sheet()).toBeNull()
  })

  it("キャンセルでは何も送らず、選びも残る", () => {
    const sent: unknown[] = []
    renderSort(collectInto(sent))
    chooseSort("X-004", "計画")
    fireEvent.click(screen.getByRole("button", { name: "計画 1 を頼む" }))
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }))

    expect(sent).toEqual([])
    expect(screen.getByRole("button", { name: "計画 1 を頼む" })).toBeDefined()
  })

  it("閉じると選びは初めに戻る", () => {
    renderSort()
    chooseSort("X-004", "計画")
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }))
    expect(sheet()).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: /仕分ける/ }))
    expect(isLater("X-004")).toBe(true)
  })

  it("ターンが動いている間は頼む口を押せず、理由を title に出す", () => {
    renderSort(() => {}, RUNNING_TURN)
    chooseSort("X-004", "計画")
    const request = screen.getByRole("button", { name: "計画 1 を頼む" })
    fireEvent.click(request)

    expect(request.getAttribute("aria-disabled")).toBe("true")
    expect(request.getAttribute("title")).toBe(FRAME_ERROR_REASON.taskRequestDuringTurn)
    expect(confirmDialog()).toBeNull()
  })

  it("「仕分ける」の Tab は分類の場面の最初の口へ、最後の口の Tab は一覧の次の口へ、最初の口の Shift+Tab は「仕分ける」へ移る", () => {
    putSession({ ...INITIAL_SESSION_STATE, tasks: knownTaskSummary(TASKS) })
    render(<TaskListBesideSheet tasks={knownTaskSummary(TASKS)} />, {
      wrapper: queryClientWrapper(),
    })
    const sortOpen = screen.getByRole("button", { name: /仕分ける/ })
    fireEvent.click(sortOpen)

    fireEvent.keyDown(sortOpen, { key: "Tab" })
    const sheetElement = sheet()
    if (sheetElement === null) {
      throw new Error("分類の場面が開いているはず")
    }
    const stops = tabbableIn(sheetElement)
    expect(document.activeElement).toBe(stops[0])

    fireEvent.keyDown(stops.at(-1) ?? document, { key: "Tab" })
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "架空の使用量" }))

    fireEvent.keyDown(stops[0] ?? document, { key: "Tab", shiftKey: true })
    expect(document.activeElement).toBe(sortOpen)
  })

  it.each([
    [
      "「閉じる」",
      () => {
        fireEvent.click(screen.getByRole("button", { name: "閉じる" }))
      },
    ],
    [
      "Esc",
      () => {
        fireEvent.keyDown(screen.getByRole("radio", { name: /計画/, checked: false }), {
          key: "Escape",
        })
      },
    ],
  ])(
    "「仕分ける」は開いているあいだだけ開く面を指し、%s で閉じるとフォーカスが戻る",
    (_how, close) => {
      putSession({ ...INITIAL_SESSION_STATE, tasks: knownTaskSummary(TASKS.slice(0, 2)) })
      render(<TaskListBesideSheet tasks={knownTaskSummary(TASKS.slice(0, 2))} />, {
        wrapper: queryClientWrapper(),
      })
      const sortOpen = screen.getByRole("button", { name: "仕分ける" })
      expect(sortOpen.getAttribute("aria-expanded")).toBe("false")
      expect(sortOpen.hasAttribute("aria-controls")).toBe(false)

      fireEvent.click(sortOpen)
      expect(sortOpen.getAttribute("aria-expanded")).toBe("true")
      expect(sortOpen.getAttribute("aria-controls")).toBe(sheet()?.id)

      close()
      expect(sheet()).toBeNull()
      expect(sortOpen.getAttribute("aria-expanded")).toBe("false")
      expect(document.activeElement).toBe(sortOpen)
    },
  )
})

describe("タスクのモーダル", () => {
  function renderBoard(
    spy: CommandSpy = () => {},
    tasks: readonly TaskSummaryItem[] = TASKS,
  ): void {
    putSession({ ...INITIAL_SESSION_STATE, tasks: knownTaskSummary(tasks) }, spy)
    render(
      <TaskBoard
        tasks={knownTaskSummary(tasks)}
        request={{ kind: "open", focus: { kind: "first" }, query: "" }}
        onClose={() => {}}
      />,
      { wrapper: queryClientWrapper() },
    )
  }

  function sortPane(): HTMLElement | null {
    return screen.queryByRole("region", { name: /ドラフトを仕分ける/ })
  }

  it("「仕分ける」で右の欄が分類の場面に替わり、選んだぶんを1通で送る", () => {
    const sent: unknown[] = []
    renderBoard(collectInto(sent))
    fireEvent.click(screen.getByRole("button", { name: "仕分ける", expanded: false }))

    expect(sortPane()?.textContent).toContain("ドラフトを仕分ける3")
    expect(screen.queryByRole("option", { selected: true })).toBeNull()
    chooseSort("X-004", "計画")
    chooseSort("X-005", "却下")
    fireEvent.change(screen.getByLabelText("却下の理由"), { target: { value: "重複" } })
    fireEvent.click(screen.getByRole("button", { name: "計画 1・却下 1 を頼む" }))
    fireEvent.click(within(confirmDialogElement()).getByRole("button", { name: "仕分ける" }))

    expect(sent).toEqual([
      expect.objectContaining({
        text: "/plan-tasks ドラフトを仕分けた。計画（承認済み）: X-004。却下: X-005（重複）",
      }),
    ])
  })

  it("「仕分ける」は開いているあいだだけ開く面を指し、「閉じる」で閉じるとフォーカスが戻る", () => {
    renderBoard()
    const sortOpen = screen.getByRole("button", { name: "仕分ける" })
    expect(sortOpen.getAttribute("aria-expanded")).toBe("false")
    expect(sortOpen.hasAttribute("aria-controls")).toBe(false)

    fireEvent.click(sortOpen)
    expect(sortOpen.getAttribute("aria-expanded")).toBe("true")
    expect(sortOpen.getAttribute("aria-controls")).toBe(sortPaneElement().id)

    fireEvent.click(within(sortPaneElement()).getByRole("button", { name: "閉じる" }))
    expect(sortOpen.getAttribute("aria-expanded")).toBe("false")
    expect(sortOpen.hasAttribute("aria-controls")).toBe(false)
    expect(document.activeElement).toBe(sortOpen)
  })

  it("一覧の行を押すと、その行の詳細に戻る", () => {
    renderBoard()
    fireEvent.click(screen.getByRole("button", { name: "仕分ける" }))
    fireEvent.click(screen.getByRole("option", { name: /X-002/ }))

    expect(sortPane()).toBeNull()
    expect(screen.getByRole("option", { name: /X-002/, selected: true })).toBeDefined()
  })

  it("閉じて開き直すと選びは初めに戻る", () => {
    renderBoard()
    fireEvent.click(screen.getByRole("button", { name: "仕分ける" }))
    chooseSort("X-004", "計画")
    fireEvent.click(within(sortPaneElement()).getByRole("button", { name: "閉じる" }))
    expect(sortPane()).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "仕分ける" }))
    expect(isLater("X-004")).toBe(true)
  })

  it("ドラフトが無ければ「仕分ける」の口は出ない", () => {
    renderBoard(() => {}, [taskOf("X-002", "todo")])

    expect(screen.queryByRole("button", { name: "仕分ける" })).toBeNull()
  })

  it("開いているあいだにドラフトが無くなると閉じ、届き直しても開き直さない", () => {
    putSession(INITIAL_SESSION_STATE, () => {})
    const request = { kind: "open", focus: { kind: "first" }, query: "" } as const
    const { rerender } = render(
      <TaskBoard tasks={knownTaskSummary(TASKS)} request={request} onClose={() => {}} />,
      { wrapper: queryClientWrapper() },
    )
    fireEvent.click(screen.getByRole("button", { name: "仕分ける" }))
    rerender(
      <TaskBoard
        tasks={knownTaskSummary([taskOf("X-002", "todo")])}
        request={request}
        onClose={() => {}}
      />,
    )
    rerender(<TaskBoard tasks={knownTaskSummary(TASKS)} request={request} onClose={() => {}} />)

    expect(sortPane()).toBeNull()
    expect(screen.getByRole("button", { name: "仕分ける", expanded: false })).toBeDefined()
  })

  function sortPaneElement(): HTMLElement {
    const pane = sortPane()
    if (pane === null) {
      throw new Error("分類の場面が無い")
    }
    return pane
  }
})
