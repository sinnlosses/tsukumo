import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { TaskItem } from "../../../../src/browser/features/task-board/components/task-item.tsx"
import { TaskState } from "../../../../src/browser/features/task-board/components/task-state.tsx"
import { loadTaskBody } from "../../../../src/browser/features/task-board/deferred-task-body.tsx"
import { boardEntries } from "../../../../src/browser/features/task-board/domain/task-board-content.ts"
import { useTaskSearchQuery } from "../../../../src/browser/features/task-board/stores/task-search-query.ts"
import { useSideSheet } from "../../../../src/browser/stores/side-sheet.ts"
import { useTaskBoardRequest } from "../../../../src/browser/stores/task-board-request.ts"
import { tabbableIn } from "../../../../src/browser/utils/tab-order.ts"
import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../src/shared/repository/task-summary.ts"
import { fakeTaskItem, knownTaskSummary, taskStatusOfWord } from "../../../fixture/session-state.ts"
import { stubPhoneWidth } from "../../phone-width.ts"
import { sheet, sheetTitle, TaskList, TaskListBesideSheet } from "./task-list-harness.tsx"

// フィクスチャはすべて手で書いた架空のタスク（タスクファイルの内容は会話ではないが、
// テストのフィクスチャとしても実物は使わない）。

beforeAll(async () => {
  await loadTaskBody()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useTaskBoardRequest.setState(useTaskBoardRequest.getInitialState(), true)
  useSideSheet.setState(useSideSheet.getInitialState(), true)
  useTaskSearchQuery.setState(useTaskSearchQuery.getInitialState(), true)
})

function known(items: readonly TaskSummaryItem[]): TaskSummaryResult {
  return knownTaskSummary(items)
}

const TASKS: readonly TaskSummaryItem[] = [
  fakeTaskItem("X-001", { summary: "架空のタスク1" }),
  fakeTaskItem("X-002", { summary: "架空のタスク2", status: "done" }),
  { ...fakeTaskItem("X-003", { summary: "架空のタスク3" }), status: taskStatusOfWord(undefined) },
  fakeTaskItem("X-004", { summary: "架空のタスク4", status: "doing" }),
]

describe("taskList", () => {
  it("tasks が不明のときは一覧の代わりに「不明」を出す", () => {
    render(<TaskList tasks={{ kind: "unknown" }} />)

    expect(screen.getByText("不明")).toBeDefined()
  })

  it("tasks が読み込み中のときはスケルトンを出し、「不明」は出さない", () => {
    render(<TaskList tasks={{ kind: "loading" }} />)

    expect(screen.getByRole("status", { name: "タスクを読み込み中" })).toBeDefined()
    expect(screen.queryByText("不明")).toBeNull()
  })

  it("空配列のときは「タスクが無い」を出す", () => {
    render(<TaskList tasks={known([])} />)

    expect(screen.getByText("タスクが無い")).toBeDefined()
  })

  it.each([
    { status: "todo", hasMark: true },
    { status: "draft", hasMark: true },
    { status: "done", hasMark: true },
    { status: "archived", hasMark: true },
    { status: undefined, hasMark: false },
  ])("status が $status の行は印を出すのが $hasMark", (expected) => {
    const items = [{ ...taskOf("X-010", "todo"), status: taskStatusOfWord(expected.status) }]
    render(<TaskList tasks={known(items)} />)
    openDoneStage()

    const item = screen.getByRole("listitem")
    expect(item.querySelector("[title] svg") !== null).toBe(expected.hasMark)
  })

  it.each([
    { name: "依存待ちの todo", status: "todo", waitingFor: ["X-001"], word: "待ち X-001" },
    { name: "待ちの無い todo", status: "todo", waitingFor: [], word: "着手可" },
    { name: "hold", status: "hold", waitingFor: [], word: "保留" },
  ])("$name の行は印の title が $word で、「未着手」「依存待ち」を出さない", (expected) => {
    const items = [{ ...taskOf("X-010", expected.status), waitingFor: expected.waitingFor }]
    render(<TaskList tasks={known(items)} />)

    const item = screen.getByRole("listitem")
    expect(item.querySelector(`[title="${expected.word}"]`) !== null).toBe(true)
    expect(item.querySelector('[title="未着手"], [title="依存待ち"]')).toBeNull()
  })

  it("互いを待つ行は、印の title が「待ち（輪）」で相手の ID を添える", () => {
    const items = [
      { ...taskOf("X-010", "todo"), dependencies: ["X-011"], waitingFor: ["X-011"] },
      { ...taskOf("X-011", "todo"), dependencies: ["X-010"], waitingFor: ["X-010"] },
    ]
    render(<TaskList tasks={known(items)} />)

    expect(row("X-010").querySelector('[title="待ち（輪） X-011"]')).not.toBeNull()
    expect(row("X-011").querySelector('[title="待ち（輪） X-010"]')).not.toBeNull()
  })

  it.each([
    { status: "doing", waitingFor: [] },
    { status: "todo", waitingFor: [] },
    { status: "todo", waitingFor: ["X-001"] },
    { status: "hold", waitingFor: [] },
    { status: "draft", waitingFor: [] },
    { status: "done", waitingFor: [] },
    { status: "archived", waitingFor: [] },
  ])("$status（待ち $waitingFor）の行は、モーダルと同じ絵と同じ語を出す", (expected) => {
    const task = { ...taskOf("X-010", expected.status), waitingFor: expected.waitingFor }
    const [entry] = boardEntries([task])
    if (entry === undefined) {
      throw new Error("1件あるはず")
    }
    const { state } = entry
    const { container } = render(
      <>
        <TaskItem
          task={task}
          state={state}
          rowId="row"
          tabIndex={0}
          query=""
          active={false}
          open={false}
          onToggle={() => {}}
        />
        <div data-testid="modal-row">
          <TaskState state={state} display="labeled" />
        </div>
      </>,
    )

    const sidebarMark = container.querySelector(`[title="${state.text}"]`)
    const labeled = screen.getByTestId("modal-row").firstElementChild
    expect(sidebarMark?.querySelector("svg")?.outerHTML).toBe(
      labeled?.querySelector("svg")?.outerHTML,
    )
    expect(labeled?.textContent).toBe(state.text)
  })

  it.each([
    { name: "着手できる Y", status: "todo", waitingFor: [], loopable: "Y", loop: "ループ可" },
    { name: "依存待ちの Y", status: "todo", waitingFor: ["X-001"], loopable: "Y", loop: "waiting" },
    { name: "hold の Y", status: "hold", waitingFor: [], loopable: "Y", loop: "waiting" },
    { name: "N", status: "todo", waitingFor: [], loopable: "N", loop: "none" },
    { name: "未設定", status: "hold", waitingFor: [], loopable: undefined, loop: "none" },
    { name: "doing の Y", status: "doing", waitingFor: [], loopable: "Y", loop: "ループ可" },
    { name: "done の Y", status: "done", waitingFor: [], loopable: "Y", loop: "absent" },
    { name: "draft の Y", status: "draft", waitingFor: [], loopable: "Y", loop: "absent" },
  ] as const)("$name の行の ∞ 列は $loop", (expected) => {
    const items = [
      {
        ...taskOf("X-010", expected.status),
        waitingFor: expected.waitingFor,
        loopable: expected.loopable,
      },
    ]
    render(<TaskList tasks={known(items)} />)
    openDoneStage()

    const item = screen.getByRole("listitem")
    const shown = item.querySelector(".task-item-loop") !== null
    const dim = item.querySelector(".task-item-loop-waiting") !== null
    expect({ shown, dim }).toEqual({
      shown: expected.loop === "ループ可" || expected.loop === "waiting",
      dim: expected.loop === "waiting",
    })
  })

  it("段の見出しに件数を出し、0件の段は出さない", () => {
    const items = [...TASKS, taskOf("X-005", "todo")]
    render(<TaskList tasks={known(items)} />)

    const heads = screen.getAllByRole("heading", { level: 3 }).map((head) => head.textContent)
    expect(heads).toEqual(["いま1", "つぎ2", "待ち1"])
    expect(screen.getByRole("button", { name: /^済み/ }).textContent).toBe("済み1")
    expect(screen.queryByText("ドラフト")).toBeNull()
  })

  it("済みの段は閉じて始まり、見出しを押すと開き、もう一度押すと閉じる", () => {
    render(<TaskList tasks={known(TASKS)} />)
    const fold = screen.getByRole("button", { name: /^済み/ })

    expect(fold.getAttribute("aria-expanded")).toBe("false")
    expect(document.getElementById("task-row-X-002")).toBeNull()

    fireEvent.click(fold)
    expect(fold.getAttribute("aria-expanded")).toBe("true")
    expect(row("X-002")).toBeDefined()

    fireEvent.click(fold)
    expect(document.getElementById("task-row-X-002")).toBeNull()
  })

  it("行は1段目に印と題、2段目に番号を持つ", () => {
    render(<TaskList tasks={known([taskOf("X-001", "todo")])} />)

    const button = row("X-001")
    expect(button.querySelector("[title] svg")).not.toBeNull()
    expect(button.textContent).toContain("架空のタスク X-001")
    expect(button.querySelector(".task-id")?.textContent).toBe("X-001")
  })

  it("作業先のあるタスクでも、行に作業先の札を出さない", () => {
    render(<TaskList tasks={known([{ ...taskOf("X-001", "todo"), workRepo: "架空の作業先" }])} />)

    expect(row("X-001").textContent).not.toContain("架空の作業先")
  })

  it("行を押すとサイドシートが開き、行が開いている印と aria-controls を持ち、もう一度押すと閉じる", () => {
    render(<TaskList tasks={known(TASKS)} />)

    fireEvent.click(row("X-001"))
    expect(row("X-001").getAttribute("aria-expanded")).toBe("true")
    expect(row("X-001").getAttribute("aria-controls")).toBe(sheet()?.id)
    expect(row("X-001").hasAttribute("aria-haspopup")).toBe(false)
    expect(sheetTitle()).toBe("架空のタスク1")
    expect(sheet()?.textContent).toContain("着手可")

    fireEvent.click(row("X-001"))
    expect(row("X-001").getAttribute("aria-expanded")).toBe("false")
    expect(row("X-001").hasAttribute("aria-controls")).toBe(false)
    expect(sheet()).toBeNull()
  })

  it("サイドシートは状態・番号・題・属性・つながり・本文の全文を持つ", () => {
    const items: readonly TaskSummaryItem[] = [
      taskOf("X-001", "todo"),
      {
        ...taskOf("X-007", "todo"),
        summary: "架空の題",
        dependencies: ["X-001"],
        labels: ["架空のラベル"],
        difficulty: "sonnet",
        body: "架空の本文の頭。\n\n架空の続き。",
      },
    ]
    render(<TaskList tasks={known(items)} />)

    fireEvent.click(row("X-007"))

    const text = sheet()?.textContent ?? ""
    for (const part of [
      "着手可",
      "X-007",
      "架空の題",
      "sonnet",
      "架空のラベル",
      "先に終わっていてほしいもの",
      "架空の本文の頭。",
      "架空の続き。",
    ]) {
      expect(text).toContain(part)
    }
  })

  it("行の2段目には難しさを3段の目盛りで出し、ラベルは出さず、loopable は Y のときだけ ∞ の印で出す", () => {
    const items: readonly TaskSummaryItem[] = [
      {
        ...taskOf("X-011", "todo"),
        difficulty: "sonnet",
        loopable: "Y",
        labels: ["任意のタグ"],
      },
      { ...taskOf("X-012", "todo"), difficulty: "opus", loopable: "N" },
    ]
    render(<TaskList tasks={known(items)} />)

    expect(
      row("X-011").querySelector("[data-attribute='difficulty']")?.getAttribute("aria-label"),
    ).toBe("難しさ sonnet")
    expect(
      row("X-012").querySelector("[data-attribute='difficulty']")?.getAttribute("aria-label"),
    ).toBe("難しさ opus")
    expect(row("X-011").textContent).not.toContain("sonnet")
    expect(row("X-011").querySelector("[aria-label='ループ可']")).not.toBeNull()
    expect(row("X-012").querySelector("[aria-label='ループ可']")).toBeNull()
    expect(row("X-011").textContent).not.toContain("任意のタグ")
  })

  it("開いている間は ↑↓ で画面の上からの順に隣の行へ移り、端では止まる", () => {
    render(<TaskList tasks={known(TASKS)} />)

    fireEvent.click(row("X-004"))
    fireEvent.keyDown(row("X-004"), { key: "ArrowDown" })
    expect(sheetTitle()).toBe("架空のタスク1")
    expect(document.activeElement).toBe(row("X-001"))

    fireEvent.keyDown(row("X-001"), { key: "ArrowUp" })
    expect(sheetTitle()).toBe("架空のタスク4")
    fireEvent.keyDown(row("X-004"), { key: "ArrowUp" })
    expect(sheetTitle()).toBe("架空のタスク4")
  })

  it("前後の口で隣の行へ移り、端では止まる", () => {
    render(<TaskList tasks={known(TASKS)} />)

    fireEvent.click(row("X-004"))
    fireEvent.click(screen.getByRole("button", { name: "次のタスク" }))
    expect(sheetTitle()).toBe("架空のタスク1")
    expect(row("X-001").getAttribute("aria-expanded")).toBe("true")

    fireEvent.click(screen.getByRole("button", { name: "前のタスク" }))
    fireEvent.click(screen.getByRole("button", { name: "前のタスク" }))
    expect(sheetTitle()).toBe("架空のタスク4")
  })

  it("前後の口は、先頭では「前のタスク」、末尾では「次のタスク」が押せない", () => {
    render(<TaskList tasks={known(TASKS)} />)
    const previous = (): HTMLElement => screen.getByRole("button", { name: "前のタスク" })
    const next = (): HTMLElement => screen.getByRole("button", { name: "次のタスク" })
    const disabled = (element: HTMLElement): boolean =>
      element.getAttribute("aria-disabled") === "true"

    fireEvent.click(row("X-004"))
    expect(disabled(previous())).toBe(true)
    expect(disabled(next())).toBe(false)

    fireEvent.click(next())
    fireEvent.click(next())
    expect(sheetTitle()).toBe("架空のタスク3")
    expect(disabled(next())).toBe(true)
    expect(disabled(previous())).toBe(false)
  })

  it("↑↓ は畳んだ済みの段の行を飛ばして畳みの口に止まり、開いた済みの段の行へは畳みの口を経て進む", () => {
    render(<TaskList tasks={known(TASKS)} />)

    fireEvent.click(row("X-003"))
    fireEvent.keyDown(row("X-003"), { key: "ArrowDown" })
    expect(document.activeElement).toBe(doneFold())
    expect(sheetTitle()).toBe("架空のタスク3")

    openDoneStage()
    fireEvent.keyDown(doneFold(), { key: "ArrowDown" })
    expect(sheetTitle()).toBe("架空のタスク2")
  })

  it("閉じている間の ↑↓ ではサイドシートを開かない", () => {
    render(<TaskList tasks={known(TASKS)} />)

    fireEvent.keyDown(row("X-001"), { key: "ArrowDown" })

    expect(sheet()).toBeNull()
  })

  it("行と段の見出しの口は Tab で1つだけ止まり、閉じていれば先頭、開いていれば開いている行、分類なら「仕分ける」に止まる", () => {
    render(<TaskList tasks={known(GROUP_TASKS)} />)

    expect(tabStopIds()).toEqual(["task-row-X-001"])

    fireEvent.click(row("X-002"))
    leaveGroup()
    expect(tabStopIds()).toEqual(["task-row-X-002"])

    fireEvent.click(sortOpen())
    leaveGroup()
    expect(tabStopIds()).toEqual(["task-sort-open"])
  })

  it("閉じていても ↑↓ で群の中をフォーカスが移り、段の見出しの口にも止まり、端で止まる。移った口が止まり場所になる", () => {
    render(<TaskList tasks={known(GROUP_TASKS)} />)

    row("X-001").focus()
    const visited = Array.from({ length: 6 }, () => {
      const id = document.activeElement?.id
      fireEvent.keyDown(document.activeElement ?? document, { key: "ArrowDown" })
      return id
    })

    expect(visited).toEqual([
      "task-row-X-001",
      "task-row-X-002",
      "task-sort-open",
      "task-row-X-003",
      "task-stage-done",
      "task-stage-done",
    ])
    expect(tabStopIds()).toEqual(["task-stage-done"])
    expect(sheet()).toBeNull()
  })

  it("開いている行の Tab はシートの最初の口へ、シートの最後の口の Tab は一覧の次の口へ、最初の口の Shift+Tab は開いている行へ移る", () => {
    render(<TaskListBesideSheet tasks={known(TASKS)} />)

    fireEvent.click(row("X-001"))
    expect(fireEvent.keyDown(row("X-004"), { key: "Tab" })).toBe(true)
    fireEvent.keyDown(row("X-001"), { key: "Tab" })
    const stops = tabbableIn(openSheet())
    expect(document.activeElement).toBe(stops[0])
    expect(stops[0]?.getAttribute("aria-label")).toBe("前のタスク")

    fireEvent.keyDown(stops.at(-1) ?? document, { key: "Tab" })
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "架空の使用量" }))

    fireEvent.keyDown(stops[0] ?? document, { key: "Tab", shiftKey: true })
    expect(document.activeElement).toBe(row("X-001"))
  })

  it("開いているあいだの ↑↓ は移り先の行を開き、段の見出しの口へ移ったときはシートを替えない", () => {
    render(<TaskList tasks={known(GROUP_TASKS)} />)

    fireEvent.click(row("X-002"))
    fireEvent.keyDown(row("X-002"), { key: "ArrowDown" })
    expect(document.activeElement).toBe(sortOpen())
    expect(sheetTitle()).toBe("架空のタスク2")

    fireEvent.keyDown(sortOpen(), { key: "ArrowDown" })
    expect(document.activeElement).toBe(row("X-003"))
    expect(sheetTitle()).toBe("架空のタスク3")
  })

  it("行・サイドシートの中の Esc と「×」で閉じ、押した行へフォーカスを戻す", () => {
    render(<TaskList tasks={known(TASKS)} />)

    fireEvent.click(row("X-001"))
    fireEvent.keyDown(row("X-001"), { key: "Escape" })
    expect(sheet()).toBeNull()
    expect(document.activeElement).toBe(row("X-001"))

    fireEvent.click(row("X-004"))
    fireEvent.keyDown(screen.getByRole("button", { name: "次のタスク" }), { key: "Escape" })
    expect(sheet()).toBeNull()
    expect(document.activeElement).toBe(row("X-004"))

    fireEvent.click(row("X-003"))
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }))
    expect(sheet()).toBeNull()
    expect(document.activeElement).toBe(row("X-003"))
  })

  it("サイドバーと入力欄を押しても閉じず、その外を押すと閉じる", () => {
    render(
      <>
        <aside data-region="sidebar">
          <TaskList tasks={known(TASKS)} />
        </aside>
        <section data-region="dispatch">
          <textarea aria-label="入力欄" />
        </section>
      </>,
    )

    fireEvent.click(row("X-001"))
    fireEvent.pointerDown(row("X-003"))
    fireEvent.pointerDown(screen.getByRole("textbox", { name: "入力欄" }))
    expect(sheetTitle()).toBe("架空のタスク1")

    fireEvent.pointerDown(document.body)
    expect(sheet()).toBeNull()
  })

  it("済みのタスクを開いたまま済みの段を畳むと閉じ、フォーカスは押した見出しに残る", () => {
    render(<TaskList tasks={known(TASKS)} />)

    openDoneStage()
    fireEvent.click(row("X-002"))
    const fold = screen.getByRole("button", { name: /^済み/ })
    fold.focus()
    fireEvent.click(fold)

    expect(sheet()).toBeNull()
    expect(fold.getAttribute("aria-expanded")).toBe("false")
    expect(document.activeElement).toBe(fold)
  })

  it("済みでないタスクを開いたまま済みの段を畳んでも閉じない", () => {
    render(<TaskList tasks={known(TASKS)} />)

    openDoneStage()
    fireEvent.click(row("X-001"))
    openDoneStage()

    expect(screen.getByRole("button", { name: /^済み/ }).getAttribute("aria-expanded")).toBe(
      "false",
    )
    expect(sheetTitle()).toBe("架空のタスク1")
  })

  it("済みの段を開いたまま開いている行が一覧から消えたら閉じ、戻っても開き直さない", () => {
    const { rerender } = render(<TaskList tasks={known(TASKS)} />)

    openDoneStage()
    fireEvent.click(row("X-002"))
    expect(sheetTitle()).toBe("架空のタスク2")

    rerender(<TaskList tasks={known(TASKS.filter((task) => task.id !== "X-002"))} />)
    expect(sheet()).toBeNull()

    rerender(<TaskList tasks={known(TASKS)} />)
    expect(sheet()).toBeNull()
  })

  it("「一覧モードで開く」はサイドシートを閉じて行へフォーカスを戻し、タスクのモーダルをそのタスクを選んで、探す語を載せ、閉じたら行へ戻るよう頼む", () => {
    render(<TaskList tasks={known(TASKS)} />)

    fireEvent.change(screen.getByRole("combobox", { name: "タスクを探す" }), {
      target: { value: "架空" },
    })
    fireEvent.click(row("X-001"))
    fireEvent.click(screen.getByRole("button", { name: "一覧モードで開く" }))

    expect(sheet()).toBeNull()
    expect(document.activeElement).toBe(row("X-001"))
    expect(useTaskBoardRequest.getState().request).toEqual({
      kind: "open",
      focus: { kind: "task", id: "X-001" },
      query: "架空",
      opener: row("X-001"),
    })
  })

  it("狭い幅では行を押すとサイドシートを開かず、タスクのモーダルをそのタスクを選んで開くよう頼む", () => {
    stubPhoneWidth(true)
    render(<TaskList tasks={known(TASKS)} />)

    fireEvent.click(row("X-004"))

    expect(sheet()).toBeNull()
    expect(useTaskBoardRequest.getState().request).toEqual({
      kind: "open",
      focus: { kind: "task", id: "X-004" },
      query: "",
      opener: row("X-004"),
    })
  })

  it("つながりの札を押すとサイドシートの中で詳細が替わってパンくずが出て、行の印も追い、Alt+← で戻る", () => {
    const items: readonly TaskSummaryItem[] = [
      ...TASKS,
      { ...taskOf("X-005", "todo"), dependencies: ["X-001"], waitingFor: ["X-001"] },
    ]
    render(<TaskList tasks={known(items)} />)

    fireEvent.click(row("X-005"))
    fireEvent.click(screen.getByRole("button", { name: /^X-001/ }))

    expect(sheetTitle()).toBe("架空のタスク1")
    expect(row("X-001").getAttribute("aria-expanded")).toBe("true")
    expect(row("X-005").getAttribute("aria-expanded")).toBe("false")
    expect(screen.getByRole("navigation", { name: "タスクのつながり" }).textContent).toContain(
      "X-005 に戻る",
    )
    expect(document.activeElement).toBe(sheet())

    fireEvent.keyDown(sheet() ?? document, { key: "ArrowLeft", altKey: true })
    expect(sheetTitle()).toBe("架空のタスク X-005")
    expect(screen.queryByRole("navigation", { name: "タスクのつながり" })).toBeNull()
  })
})

const GROUP_TASKS: readonly TaskSummaryItem[] = [
  fakeTaskItem("X-001", { summary: "架空のタスク1", status: "doing" }),
  fakeTaskItem("X-002", { summary: "架空のタスク2" }),
  fakeTaskItem("X-003", { summary: "架空のタスク3", status: "draft" }),
  fakeTaskItem("X-004", { summary: "架空のタスク4", status: "done" }),
]

/** 行と段の見出しの口のうち、Tab で止まる（tabIndex 0 の）口の id。 */
function tabStopIds(): readonly string[] {
  return [...document.querySelectorAll<HTMLElement>("button[id]")]
    .filter((button) => /^task-(?:row-|stage-|sort-open)/.test(button.id))
    .filter((button) => button.tabIndex === 0)
    .map((button) => button.id)
}

/** 群の外へフォーカスを出す。 */
function leaveGroup(): void {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }
}

function openSheet(): HTMLElement {
  const element = sheet()
  if (!(element instanceof HTMLElement)) {
    throw new Error("サイドシートが開いているはず")
  }
  return element
}

function doneFold(): HTMLElement {
  return screen.getByRole("button", { name: /^済み/ })
}

function sortOpen(): HTMLElement {
  return screen.getByRole("button", { name: "仕分ける" })
}

/** 済みの段の見出しを押して開閉する。 */
function openDoneStage(): void {
  const fold = screen.queryByRole("button", { name: /^済み/ })
  if (fold !== null) {
    fireEvent.click(fold)
  }
}

/** 行のボタン。 */
function row(id: string): HTMLElement {
  const element = document.getElementById(`task-row-${id}`)
  if (element === null) {
    throw new Error(`${id} の行が無い`)
  }
  return element
}

function taskOf(id: string, status: string): TaskSummaryItem {
  return fakeTaskItem(id, { status })
}
