import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { loadTaskBody } from "../../../../src/browser/features/task-board/deferred-task-body.tsx"
import { TaskBoard } from "../../../../src/browser/features/task-board/task-board.tsx"
import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../src/shared/repository/task-summary.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import { fakeTaskItem, knownTaskSummary } from "../../../fixture/session-state.ts"
import { queryClientWrapper } from "../../query-client.tsx"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../rpc-fetch-stub.ts"
import { putSession } from "../../session-store.ts"
import {
  isShown,
  OPEN_FIRST,
  renderSelectionBoard,
  searchBox,
  SELECTION_TASKS,
  selectionTask,
} from "./task-board-harness.tsx"

// タスクのモーダルの出し分けと、選んでいる行の移り方・つながりのたどり方。
// フィクスチャはすべて手で書いた架空の課題。

beforeAll(async () => {
  await loadTaskBody()
})

afterEach(() => {
  cleanup()
})

const ISSUE_URL = "https://example.invalid/foo/bar/issues/12"

function beadsTask(location: TaskSummaryItem["location"]): TaskSummaryItem {
  return fakeTaskItem("X-012", {
    summary: "架空の課題",
    body: "## 目的・背景\n\n架空の本文。\n",
    location,
  })
}

function renderBoard(task: TaskSummaryItem): void {
  putSession(INITIAL_SESSION_STATE)
  render(
    <TaskBoard
      tasks={knownTaskSummary([task])}
      request={{ kind: "open", focus: { kind: "first" }, query: "" }}
      onClose={() => {}}
    />,
    { wrapper: queryClientWrapper() },
  )
}

describe("タスクのモーダルの頭", () => {
  it("閉じるボタンのほかに「最新化」のボタンがある", () => {
    renderBoard(beadsTask({ kind: "none" }))

    expect(screen.getByRole("button", { name: "最新化" })).toBeDefined()
    expect(screen.getByRole("button", { name: "閉じる" })).toBeDefined()
  })
})

describe("タスクのモーダルの閉じたタスクの一言", () => {
  function renderWith(tasks: TaskSummaryResult): void {
    putSession(INITIAL_SESSION_STATE)
    render(
      <TaskBoard
        tasks={tasks}
        request={{ kind: "open", focus: { kind: "first" }, query: "" }}
        onClose={() => {}}
      />,
      { wrapper: queryClientWrapper() },
    )
  }

  it("閉じたタスクを落としたときだけ、一覧の末尾に落とした件数つきの一言を出す", () => {
    renderWith(knownTaskSummary([beadsTask({ kind: "none" })], 4))

    expect(
      screen.getByText("一部のみ（閉じたタスクは新しいものだけで、ほか 4 件は載っていません）"),
    ).toBeDefined()
  })

  it("落としていないときは一言を出さない", () => {
    renderWith(knownTaskSummary([beadsTask({ kind: "none" })]))

    expect(screen.queryByText(/一部のみ/)).toBeNull()
  })
})

describe("タスクのモーダルの保存先（Beads 方式）", () => {
  it("external_ref の URL を情報の表の Issue の行に出し、操作の帯の「Issue を開く」で新しいタブに開く", () => {
    renderBoard(beadsTask({ kind: "issue", url: ISSUE_URL }))

    expect(screen.getByText("Issue", { selector: "dt" })).toBeDefined()
    expect(screen.getByRole("link", { name: ISSUE_URL }).getAttribute("href")).toBe(ISSUE_URL)
    const open = screen.getByRole("link", { name: "Issue を開く" })
    expect(open.getAttribute("href")).toBe(ISSUE_URL)
    expect(open.getAttribute("target")).toBe("_blank")
  })

  it("保存先の無い課題は、保存先の行も開くボタンも出さない", () => {
    renderBoard(beadsTask({ kind: "none" }))

    expect(screen.queryByText("Issue")).toBeNull()
    expect(screen.queryByRole("link", { name: "Issue を開く" })).toBeNull()
  })
})

describe("タスクのモーダルのラベル", () => {
  it("ラベルを情報の表に字のまま並べ、無い課題では行ごと出さない", () => {
    renderBoard({ ...beadsTask({ kind: "none" }), labels: ["loopable:Y", "difficulty:sonnet"] })

    expect(screen.getByText("ラベル", { selector: "dt" })).toBeDefined()
    expect(screen.getByText("loopable:Y")).toBeDefined()
    expect(screen.getByText("difficulty:sonnet")).toBeDefined()

    cleanup()
    renderBoard(beadsTask({ kind: "none" }))

    expect(screen.queryByText("ラベル")).toBeNull()
  })
})

describe("タスクのモーダルの受付の依頼の文", () => {
  let fetchStub: RpcFetchStub | undefined = undefined

  afterEach(() => {
    fetchStub?.restore()
    fetchStub = undefined
  })

  it("受付から来た課題だけ、本文の先頭に依頼の文を全文で出す", async () => {
    fetchStub = stubRpcFetch(() => rpcOutput({ kind: "known", text: "架空の1行目\n架空の2行目" }))
    renderBoard({ ...beadsTask({ kind: "none" }), fromIntake: true })

    const request = await screen.findByText(/架空の1行目/)
    expect(request.textContent).toBe("架空の1行目\n架空の2行目")
    expect(screen.getByRole("article", { name: "本文" }).firstElementChild).toBe(request)

    cleanup()
    renderBoard(beadsTask({ kind: "none" }))

    expect(screen.queryByText(/架空の1行目/)).toBeNull()
    expect(fetchStub.calls()).toHaveLength(1)
  })
})

describe("タスクのモーダルの属性", () => {
  it("難しさとループをラベルとは別の行に出し、無い課題では行ごと出さない", () => {
    renderBoard({ ...beadsTask({ kind: "none" }), difficulty: "opus", loopable: "N" })

    expect(screen.getByText("難しさ", { selector: "dt" })).toBeDefined()
    expect(screen.getByText("opus", { selector: "dd *" })).toBeDefined()
    expect(screen.getByText("ループ", { selector: "dt" })).toBeDefined()
    expect(screen.getByText("手で進める", { selector: "dd *" })).toBeDefined()
    expect(screen.queryByText("ラベル")).toBeNull()

    cleanup()
    renderBoard(beadsTask({ kind: "none" }))

    expect(screen.queryByText("難しさ", { selector: "dt" })).toBeNull()
    expect(screen.queryByText("ループ", { selector: "dt" })).toBeNull()
  })
})

describe("タスクのモーダルの選択", () => {
  it("選んでいた行が絞り込みで消えると先頭へ落ち、そこから飛んで「戻る」と出ていた先頭の行へ戻る", () => {
    renderSelectionBoard(SELECTION_TASKS, OPEN_FIRST)
    fireEvent.click(screen.getByRole("option", { name: /X-002/ }))
    fireEvent.click(screen.getByRole("radio", { name: /^着手可/ }))
    expect(isShown("X-001")).toBe(true)

    fireEvent.click(screen.getByRole("link", { name: "X-002" }))
    expect(isShown("X-002")).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: "X-001 に戻る" }))

    expect(isShown("X-001")).toBe(true)
  })

  it("先頭へ落ちたあと絞り込みを外しても先頭のまま。検索で0件にしてから消すと、その前に選んでいた行へ戻る", () => {
    renderSelectionBoard(SELECTION_TASKS, OPEN_FIRST)
    fireEvent.click(screen.getByRole("option", { name: /X-002/ }))
    fireEvent.click(screen.getByRole("radio", { name: /^着手可/ }))
    fireEvent.click(screen.getByRole("radio", { name: /^すべて/ }))
    expect(isShown("X-001")).toBe(true)

    fireEvent.click(screen.getByRole("option", { name: /X-003/ }))
    fireEvent.change(searchBox(), { target: { value: "どこにも無い語" } })
    expect(screen.queryByRole("option")).toBeNull()
    fireEvent.change(searchBox(), { target: { value: "" } })

    expect(isShown("X-003")).toBe(true)
  })

  it("閉じて開き直すと検索・絞り込み・パンくずが初めに戻り、タスクを指して開くと絞り込みの外でもその行を出す", () => {
    const board = renderSelectionBoard(SELECTION_TASKS, OPEN_FIRST)
    fireEvent.click(screen.getByRole("link", { name: "X-002" }))
    fireEvent.change(searchBox(), { target: { value: "架空" } })
    fireEvent.click(screen.getByRole("radio", { name: /^着手可/ }))
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }))
    board.rerenderWith(SELECTION_TASKS, { kind: "closed" })
    board.rerenderWith(SELECTION_TASKS, OPEN_FIRST)

    expect(isShown("X-001")).toBe(true)
    expect(searchBox().value).toBe("")
    expect(screen.getByRole("radio", { name: /^すべて/ }).getAttribute("aria-checked")).toBe("true")
    expect(screen.queryByRole("navigation", { name: "タスクのつながり" })).toBeNull()
  })

  it("開き直すと、開く前に選んでいた絞り込みは「すべて」に戻る", () => {
    const board = renderSelectionBoard(SELECTION_TASKS, OPEN_FIRST)
    fireEvent.click(screen.getByRole("radio", { name: /^着手可/ }))
    board.rerenderWith(SELECTION_TASKS, {
      kind: "open",
      focus: { kind: "task", id: "X-002" },
      query: "",
    })

    expect(screen.getByRole("radio", { name: /^すべて/ }).getAttribute("aria-checked")).toBe("true")
    expect(isShown("X-002")).toBe(true)
  })
})

describe("タスクのモーダルの作業先の絞り込み", () => {
  const REPO_TASKS = [
    { ...selectionTask("X-001", "todo", "本文\n"), workRepo: "repo-a" },
    { ...selectionTask("X-002", "todo", "本文\n"), workRepo: "repo-b" },
    selectionTask("X-003", "todo", "本文\n"),
  ]

  it("作業先の札を押すとその作業先の行だけに絞れ、閉じて開き直すと全部に戻る", () => {
    const board = renderSelectionBoard(REPO_TASKS, OPEN_FIRST)
    const group = within(screen.getByRole("group", { name: "作業先で絞る" }))
    const pressed = (name: string | RegExp): string | null =>
      group.getByRole("button", { name }).getAttribute("aria-pressed")

    expect(pressed("すべて")).toBe("true")

    fireEvent.click(group.getByRole("button", { name: /^repo-b/ }))

    expect(pressed(/^repo-b/)).toBe("true")
    expect(pressed("すべて")).toBe("false")

    const optionIds = (): readonly string[] =>
      screen.getAllByRole("option").map((option) => option.id)
    expect(optionIds()).toEqual(["task-board-option-X-002"])

    board.rerenderWith(REPO_TASKS, { kind: "closed" })
    board.rerenderWith(REPO_TASKS, OPEN_FIRST)

    expect(optionIds()).toHaveLength(3)
  })

  it("作業先の付いたタスクが無ければ帯を出さない", () => {
    renderSelectionBoard(SELECTION_TASKS, OPEN_FIRST)

    expect(screen.queryByRole("group", { name: "作業先で絞る" })).toBeNull()
  })
})

describe("タスクのモーダルの検索欄と本文のリンク", () => {
  // 単体テストには Compiler が掛からないので、本文のリンクは描くたびに作り直される（組み立てた画面でも打鍵ごとに作り直される）。
  it("検索欄に打っているあいだも打ったあともフォーカスは検索欄に留まり、そのあと本文中の ID を押すと飛べる", () => {
    renderSelectionBoard(SELECTION_TASKS, OPEN_FIRST)
    searchBox().focus()

    for (const value of ["X", "X-", "X-0", "X-00"]) {
      fireEvent.change(searchBox(), { target: { value } })
      expect(document.activeElement).toBe(searchBox())
    }
    expect(isShown("X-001")).toBe(true)

    fireEvent.click(screen.getByRole("link", { name: "X-002" }))

    expect(isShown("X-002")).toBe(true)
    expect(screen.getByRole("button", { name: "X-001 に戻る" })).toBeDefined()
  })

  it("検索欄に語があるときの Esc は語だけを消して開いたまま、もう一度 Esc で閉じる", () => {
    putSession(INITIAL_SESSION_STATE)
    let closed = 0
    render(
      <TaskBoard
        tasks={knownTaskSummary(SELECTION_TASKS)}
        request={OPEN_FIRST}
        onClose={() => {
          closed += 1
        }}
      />,
      { wrapper: queryClientWrapper() },
    )
    fireEvent.change(searchBox(), { target: { value: "X-003" } })

    fireEvent.keyDown(searchBox(), { key: "Escape" })

    expect(searchBox().value).toBe("")
    expect(screen.getByRole("dialog", { name: "タスク" }).hasAttribute("open")).toBe(true)
    expect(closed).toBe(0)

    fireEvent.keyDown(searchBox(), { key: "Escape" })

    expect(closed).toBe(1)
  })
})

describe("タスクのモーダル（つながりをたどる）", () => {
  const JUMP_TASKS: readonly TaskSummaryItem[] = [
    selectionTask(
      "X-001",
      "todo",
      [
        "地の文の X-002 は押せる。X-0021 は語の途中、X-999 は一覧に無い。",
        "",
        "中身がまるごと `X-002` の inline code は押せる。`X-0025` は押せない。",
        "",
        "```",
        "X-002",
        "```",
      ].join("\n"),
    ),
    {
      ...selectionTask("X-002", "todo", "架空の本文。\n"),
      dependencies: ["X-001"],
      waitingFor: ["X-001"],
    },
    {
      ...selectionTask("X-003", "todo", "架空の本文。\n"),
      dependencies: ["X-002"],
      waitingFor: ["X-002"],
    },
  ]

  function body(): HTMLElement {
    return screen.getByRole("article", { name: "本文" })
  }

  function option(id: string): HTMLElement {
    const found = document.getElementById(`task-board-option-${id}`)
    if (found === null) {
      throw new Error(`${id} の行が無い`)
    }
    return found
  }

  function frame(): Element {
    return screen.getByRole("listbox", { name: "タスク" })
  }

  it("本文中の ID は、地の文と中身がまるごと ID の inline code で一覧にあるものだけ押せる", () => {
    renderSelectionBoard(JUMP_TASKS, OPEN_FIRST)

    expect(within(body()).getAllByRole("link", { name: "X-002" })).toHaveLength(2)
    for (const name of ["X-0021", "X-999", "X-0025"]) {
      expect(within(body()).queryByRole("link", { name })).toBeNull()
    }
  })

  it("Alt+← でもパンくずの「戻る」と同じ場所へ戻る", () => {
    renderSelectionBoard(JUMP_TASKS, OPEN_FIRST)
    fireEvent.click(within(body()).getAllByRole("link", { name: "X-002" })[0] ?? body())
    expect(isShown("X-002")).toBe(true)

    fireEvent.keyDown(frame(), { key: "ArrowLeft", altKey: true })

    expect(isShown("X-001")).toBe(true)
  })

  it("「先に終わっていてほしいもの」「これを待っているもの」の札を押すと行き来できる", () => {
    renderSelectionBoard(JUMP_TASKS, OPEN_FIRST)
    fireEvent.click(option("X-002"))

    fireEvent.click(
      within(screen.getByRole("group", { name: "先に終わっていてほしいもの" })).getByRole(
        "button",
        { name: /X-001/ },
      ),
    )
    expect(isShown("X-001")).toBe(true)

    fireEvent.click(
      within(screen.getByRole("group", { name: "これを待っているもの" })).getByRole("button", {
        name: /X-002/,
      }),
    )
    expect(isShown("X-002")).toBe(true)
  })

  it("↓ で行を移ると詳細が切り替わり、待ちのタスクは頼めない理由を添える", () => {
    renderSelectionBoard(JUMP_TASKS, OPEN_FIRST)

    fireEvent.keyDown(frame(), { key: "ArrowDown" })

    expect(isShown("X-002")).toBe(true)
    expect(
      within(screen.getByRole("group", { name: "先に終わっていてほしいもの" })).getByRole(
        "button",
        { name: /X-001/ },
      ),
    ).toBeDefined()
    expect(document.querySelector(".task-board-run-reason")?.textContent).toBe(
      "待ちが終わると頼めます",
    )
  })

  it("検索と絞り込みは組み合わさり、当たらなければその旨を出して詳細を空にする", () => {
    renderSelectionBoard(JUMP_TASKS, OPEN_FIRST)

    fireEvent.click(screen.getByRole("radio", { name: /^待ち/ }))
    fireEvent.change(searchBox(), { target: { value: "地の文" } })

    expect(screen.queryByRole("option")).toBeNull()
    expect(screen.getByText("当てはまるタスクが無い")).toBeDefined()
    expect(screen.queryByRole("region", { name: / の詳細$/ })).toBeNull()

    fireEvent.click(screen.getByRole("radio", { name: /^すべて/ }))

    expect(screen.getByRole("option", { name: /X-001/ })).toBeDefined()
  })
})

describe("タスクのモーダルの選択（一覧が届き直したとき）", () => {
  it("開いてから何も操作しないまま、先頭に別の行が来る一覧が届くと、新しい先頭の行を出す", () => {
    const board = renderSelectionBoard(SELECTION_TASKS, OPEN_FIRST)
    expect(isShown("X-001")).toBe(true)

    board.rerenderWith(
      [selectionTask("X-000", "todo", "架空の本文。\n"), ...SELECTION_TASKS],
      OPEN_FIRST,
    )

    expect(isShown("X-000")).toBe(true)
  })
})
