import { describe, expect, it } from "vitest"

import { taskViewOf } from "../../../../../src/browser/features/report/domain/task-mark.ts"
import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../../src/shared/repository/task-summary.ts"
import { fakeTaskItem, knownTaskSummary } from "../../../../fixture/session-state.ts"

function markOf(item: TaskSummaryItem) {
  const view = taskViewOf(knownTaskSummary([item]), item.id)
  return view.kind === "listed" ? view.mark : undefined
}

describe("taskViewOf の状態の印", () => {
  it.each([
    ["todo で待ちが無い", fakeTaskItem("a-1"), "● 着手可能", "emphasis"],
    [
      "todo で待ちがある",
      fakeTaskItem("a-1", { waitingFor: ["a-0"] }),
      "○ 依存の完了待ち",
      "quiet",
    ],
    ["doing", fakeTaskItem("a-1", { status: "doing" }), "◐ 着手中", "emphasis"],
    ["hold", fakeTaskItem("a-1", { status: "hold" }), "‖ 保留", "warn"],
    ["draft", fakeTaskItem("a-1", { status: "draft" }), "◇ ドラフト", "quiet"],
    ["done", fakeTaskItem("a-1", { status: "done" }), "✓ 完了", "ok"],
  ])("%s は「%s」の印で、色の役は %s", (_, item, text, role) => {
    const mark = markOf(item)

    expect(`${mark?.symbol ?? ""} ${mark?.label ?? ""}`).toBe(text)
    expect(mark?.role).toBe(role)
  })

  it("語彙の外の状態と状態の無い課題は印を出さない", () => {
    expect(markOf(fakeTaskItem("a-1", { status: "blocked" }))).toBeUndefined()
    expect(markOf({ ...fakeTaskItem("a-1"), status: { kind: "none" } })).toBeUndefined()
  })
})

describe("taskViewOf の引き方", () => {
  const listed = knownTaskSummary([
    fakeTaskItem("a-1", { summary: "架空の索引を作り直す", difficulty: "opus", loopable: "Y" }),
    fakeTaskItem("a-2", { summary: "架空の札を足す", loopable: "N" }),
    fakeTaskItem("a-3", { summary: "架空の履歴を出す" }),
  ])

  it("一覧の課題は ID の大文字小文字を無視して引き、置き場の ID・題・印・属性の行を返す", () => {
    expect(taskViewOf(listed, "A-1")).toEqual({
      kind: "listed",
      id: "a-1",
      summary: "架空の索引を作り直す",
      mark: { kind: "ready", symbol: "●", label: "着手可能", role: "emphasis" },
      attributes: "難しさ opus・ループ可",
    })
  })

  it.each([
    ["a-2", "手で進める"],
    ["a-3", ""],
  ])("%s の属性の行は「%s」で、無い属性の語は出さない", (id, attributes) => {
    expect(taskViewOf(listed, id)).toMatchObject({ kind: "listed", attributes })
  })

  it.each<readonly [string, TaskSummaryResult, string]>([
    ["一覧に無い ID", listed, "A-9"],
    ["読み込み中", { kind: "loading" }, "A-1"],
    ["読めない置き場", { kind: "unknown" }, "A-1"],
    ["置き場が無い", { kind: "no-beads" }, "A-1"],
  ])("%s は ID だけを描く bare", (_, tasks, id) => {
    expect(taskViewOf(tasks, id)).toEqual({ kind: "bare" })
  })
})
