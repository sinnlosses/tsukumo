import { describe, expect, it } from "vitest"

import {
  matchesFilter,
  matchesQuery,
} from "../../../../../src/browser/features/task-board/domain/task-board-filter.ts"
import type { TaskStateView } from "../../../../../src/browser/features/task-board/domain/task-board-view.ts"
import type { TaskSummaryItem } from "../../../../../src/shared/repository/task-summary.ts"
import { fakeTaskItem } from "../../../../fixture/session-state.ts"

// フィクスチャはすべて手で書いた架空のタスク（実物のタスクファイルは使わない）。

function taskOf(overrides: Partial<TaskSummaryItem>): TaskSummaryItem {
  return { ...fakeTaskItem("X-001", { summary: "要約" }), ...overrides }
}

describe("matchesFilter", () => {
  const doing: TaskStateView = { kind: "doing", text: "進行中" }
  const other: TaskStateView = { kind: "other", text: "archived" }

  it("「すべて」はどの状態でも当たる", () => {
    expect(matchesFilter(doing, "all")).toBe(true)
    expect(matchesFilter(other, "all")).toBe(true)
  })

  it("札は同じ種類の状態にだけ当たる", () => {
    expect(matchesFilter(doing, "doing")).toBe(true)
    expect(matchesFilter(doing, "done")).toBe(false)
  })

  it("ドラフトの札はドラフトにだけ当たる", () => {
    const draft: TaskStateView = { kind: "draft", text: "ドラフト" }
    expect(matchesFilter(draft, "draft")).toBe(true)
    expect(matchesFilter(draft, "hold")).toBe(false)
    expect(matchesFilter({ kind: "hold", text: "保留" }, "draft")).toBe(false)
  })

  it("想定外の値はどの札にも属さない", () => {
    expect(matchesFilter(other, "done")).toBe(false)
  })
})

describe("matchesQuery", () => {
  const task = taskOf({ id: "X-007", summary: "Alpha の要約", body: "本文の Beta" })

  it("空の検索（空白だけも）は全件に当たる", () => {
    expect(matchesQuery(task, "")).toBe(true)
    expect(matchesQuery(task, "  ")).toBe(true)
  })

  it("ID・要約・本文の部分一致で、大文字小文字を区別しない", () => {
    expect(matchesQuery(task, "x-007")).toBe(true)
    expect(matchesQuery(task, "alpha")).toBe(true)
    expect(matchesQuery(task, "BETA")).toBe(true)
    expect(matchesQuery(task, "gamma")).toBe(false)
  })

  it("作業先の名前の語で当たり、作業先の無いタスクは当たらない", () => {
    expect(matchesQuery({ ...task, workRepo: "Repo-Name" }, "repo-n")).toBe(true)
    expect(matchesQuery(task, "repo-n")).toBe(false)
  })

  it("全角・ハイフンの類い・長音記号で打った ID も当たり、範囲の 〜 は当たらない", () => {
    const target = taskOf({ id: "X-001" })
    const queries = ["ｘ－００１", "X‐001", "X−001", "ｘー００１"]
    expect(queries.filter((query) => !matchesQuery(target, query))).toEqual([])
    expect(matchesQuery(target, "X〜001")).toBe(false)
  })

  it("全角で書いた要約に半角の語が当たる", () => {
    expect(matchesQuery(taskOf({ id: "Y-002", summary: "ｘ－００１を直す" }), "x-001")).toBe(true)
  })
})
