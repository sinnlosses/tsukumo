import { describe, expect, it } from "vitest"

import {
  boardContent,
  boardEntries,
  defaultBoardRow,
  selectionOf,
  type BoardEntry,
  type BoardSelected,
} from "../../../../../src/browser/features/task-board/domain/task-board-content.ts"
import { matchesFilter } from "../../../../../src/browser/features/task-board/domain/task-board-filter.ts"
import type {
  TaskBoardContent,
  TaskStateView,
} from "../../../../../src/browser/features/task-board/domain/task-board-view.ts"
import { FRAME_ERROR_REASON } from "../../../../../src/shared/frame-error-reason.ts"
import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../../src/shared/repository/task-summary.ts"
import {
  fakeTaskItem,
  knownTaskSummary,
  taskStatusOfWord,
} from "../../../../fixture/session-state.ts"

type BoardContentInput = Parameters<typeof boardContent>[7]

// フィクスチャはすべて手で書いた架空のタスク（実物のタスクファイルは使わない）。

function taskOf(id: string, overrides: Partial<TaskSummaryItem>): TaskSummaryItem {
  return { ...fakeTaskItem(id, { summary: `${id} の要約` }), ...overrides }
}

function statesOf(items: readonly TaskSummaryItem[]): readonly TaskStateView[] {
  return boardEntries(items).map((entry) => entry.state)
}

describe("boardEntries の状態の言い方", () => {
  it("依存の無い todo は着手できる", () => {
    expect(statesOf([taskOf("X-001", {})])).toEqual([{ kind: "ready", text: "着手可" }])
  })

  it("済んでいない依存を持つ todo は待ちで、その ID を字に添える", () => {
    expect(
      statesOf([
        taskOf("X-001", {}),
        taskOf("X-002", { dependencies: ["X-001"], waitingFor: ["X-001"] }),
      ]).at(1),
    ).toEqual({ kind: "blocked", text: "待ち X-001" })
  })

  it("保留は待ちが残っていれば ID を添え、無ければ字だけ", () => {
    const states = statesOf([
      taskOf("X-001", {}),
      taskOf("X-002", {
        status: taskStatusOfWord("hold"),
        dependencies: ["X-001"],
        waitingFor: ["X-001"],
      }),
      taskOf("X-003", { status: taskStatusOfWord("hold") }),
    ])
    expect(states.at(1)).toEqual({ kind: "hold", text: "保留 · X-001" })
    expect(states.at(2)).toEqual({ kind: "hold", text: "保留" })
  })

  it("輪になった待ちは「待ち（輪）」と言い、輪へ向かって待つだけのタスクは今の言い方のまま", () => {
    expect(
      statesOf([
        taskOf("C-1", { dependencies: ["C-2"], waitingFor: ["C-2"] }),
        taskOf("C-2", { dependencies: ["C-1"], waitingFor: ["C-1"] }),
        taskOf("C-3", { dependencies: ["C-3"], waitingFor: ["C-3"] }),
        taskOf("C-4", { dependencies: ["C-1"], waitingFor: ["C-1"] }),
      ]),
    ).toEqual([
      { kind: "blocked", text: "待ち（輪） C-2" },
      { kind: "blocked", text: "待ち（輪） C-1" },
      { kind: "blocked", text: "待ち（輪） C-3" },
      { kind: "blocked", text: "待ち C-1" },
    ])
  })

  it("輪の中の保留は「保留（輪）」と言い、進行中は輪の中でも「進行中」のまま", () => {
    expect(
      statesOf([
        taskOf("C-1", {
          status: taskStatusOfWord("hold"),
          dependencies: ["C-2"],
          waitingFor: ["C-2"],
        }),
        taskOf("C-2", {
          status: taskStatusOfWord("doing"),
          dependencies: ["C-1"],
          waitingFor: ["C-1"],
        }),
      ]),
    ).toEqual([
      { kind: "hold", text: "保留（輪） · C-2" },
      { kind: "doing", text: "進行中" },
    ])
  })

  it("ドラフトは todo・hold と別の言い方になる", () => {
    expect(statesOf([taskOf("X-001", { status: taskStatusOfWord("draft") })])).toEqual([
      { kind: "draft", text: "ドラフト" },
    ])
  })

  it("進行中・完了・想定外の値はそれぞれの言い方になる", () => {
    expect(
      statesOf([
        taskOf("X-002", { status: taskStatusOfWord("doing") }),
        taskOf("X-003", { status: taskStatusOfWord("done") }),
        taskOf("X-005", { status: taskStatusOfWord("archived") }),
        taskOf("X-006", { status: taskStatusOfWord(undefined) }),
      ]),
    ).toEqual([
      { kind: "doing", text: "進行中" },
      { kind: "done", text: "完了" },
      { kind: "other", text: "archived" },
      { kind: "other", text: "—" },
    ])
  })
})

describe("defaultBoardRow", () => {
  function chosenId(items: readonly TaskSummaryItem[]): string | undefined {
    const selected = defaultBoardRow(boardEntries(items))
    return selected.kind === "some" ? selected.entry.task.id : undefined
  }

  it("進行中があれば、その先頭を選ぶ", () => {
    expect(
      chosenId([
        taskOf("X-001", { status: taskStatusOfWord("done") }),
        taskOf("X-002", {}),
        taskOf("X-003", { status: taskStatusOfWord("doing") }),
        taskOf("X-004", { status: taskStatusOfWord("doing") }),
      ]),
    ).toBe("X-003")
  })

  it("進行中が無ければ、着手可の先頭を選ぶ", () => {
    expect(
      chosenId([
        taskOf("X-001", { status: taskStatusOfWord("done") }),
        taskOf("X-002", { status: taskStatusOfWord("hold") }),
        taskOf("X-003", {}),
      ]),
    ).toBe("X-003")
  })

  it("進行中も着手可も無ければ、先頭の行を選ぶ", () => {
    expect(
      chosenId([
        taskOf("X-001", { status: taskStatusOfWord("done") }),
        taskOf("X-002", { status: taskStatusOfWord("draft") }),
      ]),
    ).toBe("X-001")
  })

  it("行が0件なら選ばない", () => {
    expect(chosenId([])).toBeUndefined()
  })
})

describe("boardContent", () => {
  const NO_BREADCRUMB: BoardContentInput = {
    query: "",
    filter: "all",
    run: () => {},
    onJump: () => {},
    onCopy: () => {},
    breadcrumb: { kind: "none" },
    turnRunning: false,
  }

  function selectedOf(entries: readonly BoardEntry[], selectedId: string): BoardSelected {
    const entry = entries.find((candidate) => candidate.task.id === selectedId)
    return entry === undefined ? { kind: "none" } : { kind: "some", entry }
  }

  function contentOf(tasks: TaskSummaryResult, selectedId: string): TaskBoardContent {
    const items = tasks.kind === "known" ? tasks.items : []
    const entries = boardEntries(items)
    const byId = new Map(entries.map((entry) => [entry.task.id, entry]))
    return boardContent(
      tasks,
      entries,
      byId,
      [{ stage: "next", label: "つぎ", entries }],
      selectedOf(entries, selectedId),
      (entry) => matchesFilter(entry.state, NO_BREADCRUMB.filter),
      new Set(items.map((item) => item.id)),
      NO_BREADCRUMB,
    )
  }

  function known(items: readonly TaskSummaryItem[]): TaskSummaryResult {
    return knownTaskSummary(items)
  }

  it("読み込み中は loading、読めないときは unknown、0件なら empty", () => {
    expect(contentOf({ kind: "loading" }, "")).toEqual({ kind: "loading" })
    expect(contentOf({ kind: "unknown" }, "")).toEqual({ kind: "unknown" })
    expect(contentOf(known([]), "")).toEqual({ kind: "empty" })
  })

  it("一覧を行と札へ畳み、選んだ行に印を付ける", () => {
    const content = contentOf(
      known([taskOf("X-001", {}), taskOf("X-002", { status: taskStatusOfWord("done") })]),
      "X-001",
    )
    if (content.kind !== "known") {
      throw new Error("known のはず")
    }

    expect(content.rows.map((row) => [row.id, row.selected])).toEqual([
      ["X-001", true],
      ["X-002", false],
    ])
    expect(content.activeOptionId).toBe("task-board-option-X-001")
    expect(content.chips.map((chip) => [chip.filter, chip.count, chip.pressed])).toEqual([
      ["all", 2, true],
      ["doing", 0, false],
      ["ready", 1, false],
      ["blocked", 0, false],
      ["hold", 0, false],
      ["draft", 0, false],
      ["done", 1, false],
    ])
  })

  it("作業先の札は件数を全体で数えて出た順に並べ、作業先の無い一覧では空", () => {
    const withRepos = contentOf(
      known([
        taskOf("X-001", { workRepo: "repo-b" }),
        taskOf("X-002", {}),
        taskOf("X-003", { workRepo: "repo-a" }),
        taskOf("X-004", { workRepo: "repo-b" }),
      ]),
      "X-001",
    )
    const without = contentOf(known([taskOf("X-001", {})]), "X-001")
    if (withRepos.kind !== "known" || without.kind !== "known") {
      throw new Error("known のはず")
    }

    expect(withRepos.workRepos).toEqual([
      { name: "repo-b", count: 2, pressed: false },
      { name: "repo-a", count: 1, pressed: false },
    ])
    expect(withRepos.rows.map((row) => row.workRepo)).toEqual([
      "repo-b",
      undefined,
      "repo-a",
      "repo-b",
    ])
    expect(without.workRepos).toEqual([])
  })

  it("詳細に依存と依存元の札・置き場所の口・頼めるかを畳む", () => {
    const content = contentOf(
      known([
        taskOf("X-001", { status: taskStatusOfWord("doing") }),
        taskOf("X-002", {
          dependencies: ["X-001", "X-999"],
          waitingFor: ["X-001"],
          location: { kind: "issue", url: "https://example.invalid/issues/2" },
        }),
        taskOf("X-003", { dependencies: ["X-002"], waitingFor: ["X-002"] }),
      ]),
      "X-002",
    )
    if (content.kind !== "known" || content.selection.kind !== "some") {
      throw new Error("選択があるはず")
    }
    const { detail, opener, run } = content.selection

    expect(detail.dependencies.map((card) => [card.kind, card.id])).toEqual([
      ["listed", "X-001"],
      ["unlisted", "X-999"],
    ])
    expect(detail.dependents.map((card) => card.id)).toEqual(["X-003"])
    expect(opener).toEqual({ kind: "issue", url: "https://example.invalid/issues/2" })
    expect(run).toEqual({ kind: "unavailable", reason: "待ちが終わると頼めます" })
  })

  it("輪の待ちと輪の保留の頼む口は輪で解けないことを理由にし、輪の中の進行中は着手済みを理由にする", () => {
    const tasks = known([
      taskOf("C-1", { dependencies: ["C-2"], waitingFor: ["C-2"] }),
      taskOf("C-2", {
        status: taskStatusOfWord("hold"),
        dependencies: ["C-3"],
        waitingFor: ["C-3"],
      }),
      taskOf("C-3", {
        status: taskStatusOfWord("doing"),
        dependencies: ["C-1"],
        waitingFor: ["C-1"],
      }),
    ])
    const runOf = (id: string): unknown => {
      const content = contentOf(tasks, id)
      return content.kind === "known" && content.selection.kind === "some"
        ? content.selection.run
        : undefined
    }

    expect([runOf("C-1"), runOf("C-2"), runOf("C-3")]).toEqual([
      { kind: "unavailable", reason: "依存が輪になっていて解けません" },
      { kind: "unavailable", reason: "依存が輪になっていて解けません" },
      { kind: "unavailable", reason: "着手済みです" },
    ])
  })

  it("ターン進行中は着手可の頼む口を押せなくし、ドラフトの口には理由を添える", () => {
    const running: BoardContentInput = { ...NO_BREADCRUMB, turnRunning: true }
    const runOfFirst = (items: readonly TaskSummaryItem[]): unknown => {
      const entries = boardEntries(items)
      const [first] = entries
      if (first === undefined) {
        throw new Error("1件あるはず")
      }
      return selectionOf(first, entries, new Map(entries.map((e) => [e.task.id, e])), running).run
    }

    expect(runOfFirst([taskOf("X-001", {})])).toEqual({
      kind: "unavailable",
      reason: FRAME_ERROR_REASON.taskRequestDuringTurn,
    })
    expect(runOfFirst([taskOf("X-002", { status: taskStatusOfWord("draft") })])).toMatchObject({
      kind: "draft",
      blockedReason: FRAME_ERROR_REASON.taskRequestDuringTurn,
    })
  })

  it("ドラフトの詳細では「計画する」「却下する」の口を返す", () => {
    const content = contentOf(
      known([taskOf("X-001", { status: taskStatusOfWord("draft") })]),
      "X-001",
    )
    if (content.kind !== "known" || content.selection.kind !== "some") {
      throw new Error("選択があるはず")
    }

    expect(content.selection.run.kind).toBe("draft")
  })

  it("詳細に属性が写る", () => {
    const tasks = known([
      taskOf("X-001", { difficulty: "haiku", loopable: "N" }),
      taskOf("X-002", {}),
    ])
    const attributesOf = (id: string): readonly unknown[] => {
      const content = contentOf(tasks, id)
      return content.kind === "known" && content.selection.kind === "some"
        ? [content.selection.detail.difficulty, content.selection.detail.loopable]
        : []
    }

    expect([attributesOf("X-001"), attributesOf("X-002")]).toEqual([
      ["haiku", "N"],
      [undefined, undefined],
    ])
  })

  it("詳細のラベルは labels の字のまま、無ければ空", () => {
    const tasks = known([
      taskOf("X-001", { labels: ["loopable:Y", "difficulty:sonnet"] }),
      taskOf("X-002", {}),
    ])
    const labelsOf = (id: string): readonly string[] | undefined => {
      const content = contentOf(tasks, id)
      return content.kind === "known" && content.selection.kind === "some"
        ? content.selection.detail.labels
        : undefined
    }

    expect([labelsOf("X-001"), labelsOf("X-002")]).toEqual([
      ["loopable:Y", "difficulty:sonnet"],
      [],
    ])
  })
})
