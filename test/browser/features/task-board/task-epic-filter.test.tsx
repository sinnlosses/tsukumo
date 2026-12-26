import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { TaskSummaryItem } from "../../../../src/shared/repository/task-summary.ts"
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

function chipOf(id: string): HTMLElement | null {
  return row(id).parentElement?.querySelector<HTMLElement>("button[aria-pressed]") ?? null
}

function pressChip(id: string): void {
  const chip = chipOf(id)
  if (chip === null) {
    throw new Error(`${id} の札が無い`)
  }
  fireEvent.click(chip)
}

function shownIds(): readonly string[] {
  return [...document.querySelectorAll('[id^="task-row-"]')].map((element) =>
    element.id.slice("task-row-".length),
  )
}

describe("タスクの行のエピックの札", () => {
  it("エピックに属する行にだけ札が出る", () => {
    render(<TaskList tasks={known(EPIC_TASKS)} />)

    // ToggleButton は幅の確保用に字を2回描くので、部分一致で見る。
    expect(chipOf("X-001")?.textContent).toContain("架空のエピック")
    expect(chipOf("X-003")).toBeNull()
  })

  it("札を押すと子だけが段の並びのまま残り、もう一度押すと戻る", () => {
    render(<TaskList tasks={known(EPIC_TASKS)} />)
    openDoneStage()

    pressChip("X-001")

    expect(shownIds()).toEqual(["X-004", "X-001", "X-002"])
    expect(chipOf("X-001")?.getAttribute("aria-pressed")).toBe("true")

    pressChip("X-001")

    expect(shownIds()).toEqual(["X-004", "X-001", "X-003", "X-002"])
  })

  it("語の絞り込みと重なる", () => {
    render(<TaskList tasks={known(EPIC_TASKS)} />)
    pressChip("X-001")

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "架空の起動" } })

    expect(shownIds()).toEqual([])
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "検索" } })
    expect(shownIds()).toEqual(["X-001"])
  })

  it("条件の外すボタンで絞りが解ける", () => {
    render(<TaskList tasks={known(EPIC_TASKS)} />)
    pressChip("X-001")

    fireEvent.click(screen.getByRole("button", { name: "エピックの絞り込みを外す" }))

    expect(shownIds()).toContain("X-003")
    expect(screen.queryByRole("button", { name: "エピックの絞り込みを外す" })).toBeNull()
  })

  it("一覧から子が消えたら絞りが解けた扱いになる", () => {
    const view = render(<TaskList tasks={known(EPIC_TASKS)} />)
    pressChip("X-001")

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
    pressChip("X-001")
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
