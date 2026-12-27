import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { tabbableIn } from "../../../../src/browser/utils/tab-order.ts"
import type { TaskSummaryItem } from "../../../../src/shared/repository/task-summary.ts"
import { fakeTaskItem } from "../../../fixture/session-state.ts"
import {
  known,
  openDoneStage,
  row,
  sheet,
  sheetTitle,
  TASKS,
  TaskList,
  TaskListBesideSheet,
} from "./task-list-harness.tsx"
import "./task-list-teardown.ts"

describe("taskList（キーボードとフォーカス）", () => {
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

  it("探す欄の、Safari が変換の確定で送る Enter（keyCode 229）では行が開かない", () => {
    render(<TaskList tasks={known(TASKS)} />)
    const input = screen.getByRole("combobox", { name: "タスクを探す" })
    fireEvent.change(input, { target: { value: "架空" } })

    fireEvent.keyDown(input, { key: "Enter", isComposing: false, keyCode: 229 })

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
