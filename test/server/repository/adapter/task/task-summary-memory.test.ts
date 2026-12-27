import { writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  readTaskSummaryMemory,
  writeTaskSummaryMemory,
} from "../../../../../src/server/repository/adapter/task/task-summary-memory.ts"
import type { TaskSummaryItem } from "../../../../../src/shared/repository/task-summary.ts"
import { taskStatusOfWord } from "../../../../fixture/session-state.ts"
import { useTempDir } from "../../../../fixture/temp-dir.ts"

const root = useTempDir("task-summary-memory")

function memoryPath(): string {
  return join(root(), "task-summary.json")
}

function item(id: string, overrides: Partial<TaskSummaryItem> = {}): TaskSummaryItem {
  return {
    id,
    summary: `${id} の要約`,
    status: taskStatusOfWord("todo"),
    dependencies: [],
    waitingFor: [],
    labels: [],
    difficulty: undefined,
    loopable: undefined,
    workRepo: undefined,
    epic: undefined,
    importance: "normal",
    urgency: "normal",
    body: "本文",
    location: { kind: "none" },
    createdAtEpochMilliseconds: 1_000,
    fromIntake: undefined,
    ...overrides,
  }
}

describe("タスク一覧の記憶", () => {
  it("書いた一覧を、undefined の欄・ラベルも含めて同じ形で読み戻す", () => {
    const items = [
      item("t-1", {
        dependencies: ["t-2"],
        waitingFor: ["t-2"],
        labels: ["任意のタグ"],
        difficulty: "opus",
        loopable: "N",
        workRepo: "架空の作業先",
        epic: { id: "t-9", title: "架空のエピック" },
      }),
      item("t-2", { location: { kind: "issue", url: "https://example.test/2" } }),
      item("t-3", { status: taskStatusOfWord("draft"), fromIntake: true }),
    ]

    writeTaskSummaryMemory("/work/a", items, memoryPath())

    expect(readTaskSummaryMemory("/work/a", memoryPath())).toStrictEqual(items)
  })

  it("作業ディレクトリごとに分けて持つ", () => {
    writeTaskSummaryMemory("/work/a", [item("t-1")], memoryPath())
    writeTaskSummaryMemory("/work/b", [item("t-2")], memoryPath())

    expect(readTaskSummaryMemory("/work/a", memoryPath())?.map((entry) => entry.id)).toStrictEqual([
      "t-1",
    ])
    expect(readTaskSummaryMemory("/work/c", memoryPath())).toBeUndefined()
  })

  it("同じ作業ディレクトリへ書き直すと置き換わる", () => {
    writeTaskSummaryMemory("/work/a", [item("t-1")], memoryPath())
    writeTaskSummaryMemory("/work/a", [item("t-9")], memoryPath())

    expect(readTaskSummaryMemory("/work/a", memoryPath())?.map((entry) => entry.id)).toStrictEqual([
      "t-9",
    ])
  })

  it("上限（8件）を超えたら古い作業ディレクトリから落とす", () => {
    for (let index = 0; index <= 8; index += 1) {
      writeTaskSummaryMemory(`/work/${index}`, [item("t-1")], memoryPath())
    }

    expect(readTaskSummaryMemory("/work/0", memoryPath())).toBeUndefined()
    expect(readTaskSummaryMemory("/work/1", memoryPath())).toBeDefined()
    expect(readTaskSummaryMemory("/work/8", memoryPath())).toBeDefined()
  })

  it.each([
    ["ファイルが無い", undefined],
    ["壊れている", "{ not json"],
    ["版が違う", JSON.stringify({ v: 2, entries: [{ cwd: "/work/a", items: [] }] })],
    ["版が 4（属性を持つ前）", JSON.stringify({ v: 4, entries: [{ cwd: "/work/a", items: [] }] })],
    [
      "版が 7（作成時刻を持つ前）",
      JSON.stringify({ v: 7, entries: [{ cwd: "/work/a", items: [] }] }),
    ],
    [
      "版が 8（受付から来た印を持つ前）",
      JSON.stringify({ v: 8, entries: [{ cwd: "/work/a", items: [] }] }),
    ],
    ["形が違う", JSON.stringify({ v: 5, entries: [{ cwd: "/work/a", items: [{ id: 1 }] }] })],
  ])("%sときは無いものとして扱う", (_name, content) => {
    if (content !== undefined) {
      writeFileSync(memoryPath(), content)
    }

    expect(readTaskSummaryMemory("/work/a", memoryPath())).toBeUndefined()
  })

  it("書けない保存先でも例外を投げない", () => {
    const blocked = join(root(), "blocked")
    writeFileSync(blocked, "ファイル")

    expect(() => {
      writeTaskSummaryMemory("/work/a", [item("t-1")], join(blocked, "task-summary.json"))
    }).not.toThrow()
  })
})
