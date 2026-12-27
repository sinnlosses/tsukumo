import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../src/shared/repository/task-summary.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../src/shared/session/session-state.ts"
import { characterInfo } from "../../../fixture/character.ts"
import { fakeTaskItem } from "../../../fixture/session-state.ts"
import { putSession } from "../../session-store.ts"
import { known, openDoneStage, row, TaskList } from "./task-list-harness.tsx"
import "./task-list-teardown.ts"

// フィクスチャはすべて手で書いた架空のタスク。

const EPIC = { id: "E-100", title: "架空のエピック" }
const EPIC_TASKS: readonly TaskSummaryItem[] = [
  fakeTaskItem("X-001", { summary: "架空の検索の差し替え", epic: EPIC, loopable: "Y" }),
  fakeTaskItem("X-002", { summary: "架空の索引の削除", status: "done", epic: EPIC }),
  fakeTaskItem("X-003", { summary: "架空の起動の修正" }),
  fakeTaskItem("X-004", { summary: "架空の通知の整理", status: "doing", epic: EPIC }),
]

/** 行の下のエピックの題のボタン。 */
function epicOf(id: string): HTMLElement | null {
  const item = row(id).parentElement
  return item === null
    ? null
    : within(item).queryByRole<HTMLElement>("button", { name: EPIC.title })
}

function pressEpic(id: string): void {
  const epic = epicOf(id)
  if (epic === null) {
    throw new Error(`${id} にエピックの題が無い`)
  }
  fireEvent.click(epic)
}

function clearFilter(): void {
  fireEvent.click(screen.getByRole("button", { name: "エピックの絞り込みを外す" }))
}

function shownIds(): readonly string[] {
  return [...document.querySelectorAll('[id^="task-row-"]')].map((element) =>
    element.id.slice("task-row-".length),
  )
}

describe("タスクの行のエピックの題", () => {
  it("エピックに属する行にだけ題が出る", () => {
    render(<TaskList tasks={known(EPIC_TASKS)} />)

    expect(epicOf("X-001")).not.toBeNull()
    expect(epicOf("X-003")).toBeNull()
  })

  it("題を押すと子だけが段の並びのまま残り、条件を外すと戻る", () => {
    render(<TaskList tasks={known(EPIC_TASKS)} />)
    openDoneStage()

    pressEpic("X-001")

    expect(shownIds()).toEqual(["X-004", "X-001", "X-002"])

    clearFilter()

    expect(shownIds()).toEqual(["X-004", "X-001", "X-003", "X-002"])
  })

  it("絞っているあいだは題を条件の欄にだけ出し、フォーカスは押した行に残る", () => {
    render(<TaskList tasks={known(EPIC_TASKS)} />)

    pressEpic("X-001")

    expect(screen.getAllByText(EPIC.title)).toHaveLength(1)
    expect(epicOf("X-001")).toBeNull()
    expect(document.activeElement).toBe(row("X-001"))
  })

  it("条件の欄に、一覧から落ちた子も含めた件数を出す", () => {
    const tasks: TaskSummaryResult = {
      kind: "known",
      items: EPIC_TASKS,
      omittedClosedCount: 4,
      epics: [{ ...EPIC, childCount: 7, doneCount: 5 }],
    }
    render(<TaskList tasks={tasks} />)

    pressEpic("X-001")

    expect(screen.queryByText("7件中5件が済み")).not.toBeNull()
  })

  it("語の絞り込みと重なる", () => {
    render(<TaskList tasks={known(EPIC_TASKS)} />)
    pressEpic("X-001")

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "架空の起動" } })

    expect(shownIds()).toEqual([])
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "検索" } })
    expect(shownIds()).toEqual(["X-001"])
  })

  it("条件を外すと条件の欄が消え、フォーカスは絞るときに押した行へ戻る", () => {
    render(<TaskList tasks={known(EPIC_TASKS)} />)
    pressEpic("X-001")
    screen.getByRole("button", { name: "エピックの絞り込みを外す" }).focus()

    clearFilter()

    expect(screen.queryByRole("button", { name: "エピックの絞り込みを外す" })).toBeNull()
    expect(document.activeElement).toBe(row("X-001"))
  })

  it("一覧から子が消えたら絞りが解けた扱いになる", () => {
    const view = render(<TaskList tasks={known(EPIC_TASKS)} />)
    pressEpic("X-001")

    view.rerender(<TaskList tasks={known([fakeTaskItem("X-003")])} />)

    expect(shownIds()).toEqual(["X-003"])
    expect(screen.queryByRole("button", { name: "エピックの絞り込みを外す" })).toBeNull()
  })
})

describe("このエピックを進める", () => {
  /** 送られたコマンドを `sent` に溜めて、`X-001` のエピックで絞った一覧を描く。 */
  function renderFiltered(
    sent: unknown[],
    tasks: readonly TaskSummaryItem[] = EPIC_TASKS,
    overrides: Partial<SessionState> = {},
  ): void {
    putSession(
      {
        ...INITIAL_SESSION_STATE,
        character: characterInfo(),
        tasks: known(tasks),
        ...overrides,
      },
      (command) => {
        sent.push(command)
      },
    )
    render(<TaskList tasks={known(tasks)} />)
    pressEpic("X-001")
  }

  function runButton(): HTMLElement {
    return screen.getByRole("button", { name: "このエピックを進める" })
  }

  it("絞る前は口が無い", () => {
    render(<TaskList tasks={known(EPIC_TASKS)} />)

    expect(screen.queryByRole("button", { name: "このエピックを進める" })).toBeNull()
  })

  it("確定すると着手できる子を見せてから、エピックを渡す依頼の文を送る", () => {
    const sent: unknown[] = []
    renderFiltered(sent)

    fireEvent.click(runButton())
    expect(document.querySelector("dialog")?.textContent).toContain("着手できる 1 件（X-001）")
    fireEvent.click(screen.getByRole("button", { name: "頼む" }))

    expect(sent).toEqual([
      expect.objectContaining({ text: "/loop /next-task エピック E-100", images: [] }),
    ])
    expect(document.querySelector("dialog")).toBeNull()
  })

  it("キャンセルでは送らない", () => {
    const sent: unknown[] = []
    renderFiltered(sent)

    fireEvent.click(runButton())
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }))

    expect(sent).toEqual([])
    expect(document.querySelector("dialog")).toBeNull()
  })

  it.each([
    {
      name: "着手できる子が無い",
      tasks: [fakeTaskItem("X-001", { epic: EPIC, loopable: "N" })],
      overrides: {},
    },
    {
      name: "ターンが動いている",
      tasks: EPIC_TASKS,
      overrides: { turn: { kind: "running", startedAt: 0 } } satisfies Partial<SessionState>,
    },
  ])("$name あいだは押せない", ({ tasks, overrides }) => {
    renderFiltered([], tasks, overrides)

    fireEvent.click(runButton())

    expect(runButton().getAttribute("aria-disabled")).toBe("true")
    expect(document.querySelector("dialog")).toBeNull()
  })
})
