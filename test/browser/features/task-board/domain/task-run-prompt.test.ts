import { describe, expect, it } from "vitest"

import {
  taskRunStandingOf,
  type DraftDrop,
  type SingleTaskRequest,
  type TaskRunStanding,
  type TaskRunTarget,
} from "../../../../../src/browser/features/task-board/domain/task-run-prompt.ts"
import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../../src/shared/repository/task-summary.ts"
import { fakeTaskItem, knownTaskSummary } from "../../../../fixture/session-state.ts"

// フィクスチャはすべて手で書いた架空のタスク。

const FIXED = "タスク ABC-1 を進めて。"
const HELD_NOTE = "このタスクは保留なので、着手の前に判断を聞いて。"

const DRAFTS = knownTaskSummary(
  ["ABC-1", "ABC-2", "ABC-3", "ABC-4"].map((id) => fakeTaskItem(id, { status: "draft" })),
)

function sortTarget(plans: readonly string[], drops: readonly DraftDrop[]): TaskRunTarget {
  return { kind: "sort", request: { kind: "sort", plans, drops } }
}

function sortPrompt(plans: readonly string[], drops: readonly DraftDrop[]): string {
  return promptOf(taskRunStandingOf(sortTarget(plans, drops), DRAFTS))
}

function taskTarget(request: SingleTaskRequest): TaskRunTarget {
  return { kind: "task", taskId: "ABC-1", request }
}

/** ABC-1 を `status`（語）にした一覧で、ABC-1 への頼みの文面。 */
function taskPrompt(request: SingleTaskRequest, status: string, launchSkill?: string): string {
  return promptOf(
    taskRunStandingOf(
      taskTarget(request),
      knownTaskSummary([fakeTaskItem("ABC-1", { status })]),
      launchSkill,
    ),
  )
}

function promptOf(standing: TaskRunStanding): string {
  if (standing.kind === "refused") {
    throw new Error(`頼めるはずが断った: ${standing.refusal.kind}`)
  }
  return standing.prompt
}

describe("taskRunStandingOf の sort の文面", () => {
  it("計画だけなら計画の ID を並べる", () => {
    expect(sortPrompt(["ABC-1", "ABC-2"], [])).toBe(
      "/plan-tasks ドラフトを仕分けた。計画（承認済み）: ABC-1, ABC-2",
    )
  })

  it("却下だけなら理由を括弧で添える", () => {
    expect(sortPrompt([], [{ id: "ABC-3", reason: "済み" }])).toBe(
      "/plan-tasks ドラフトを仕分けた。却下: ABC-3（済み）",
    )
  })

  it("計画と却下の両方を1通にまとめる", () => {
    expect(
      sortPrompt(
        ["ABC-1"],
        [
          { id: "ABC-3", reason: "済み" },
          { id: "ABC-4", reason: "重複" },
        ],
      ),
    ).toBe(
      "/plan-tasks ドラフトを仕分けた。計画（承認済み）: ABC-1。却下: ABC-3（済み）, ABC-4（重複）",
    )
  })

  it("理由が空・空白だけの却下は括弧を付けない", () => {
    expect(
      sortPrompt(
        [],
        [
          { id: "ABC-3", reason: "" },
          { id: "ABC-4", reason: "  " },
        ],
      ),
    ).toBe("/plan-tasks ドラフトを仕分けた。却下: ABC-3, ABC-4")
  })
})

describe("taskRunStandingOf の start の文面", () => {
  it("起動スキルが空・未指定なら固定の文面で、保留なら旨が末尾に続く", () => {
    expect(taskPrompt({ kind: "start" }, "todo")).toBe(FIXED)
    expect(taskPrompt({ kind: "start" }, "todo", "")).toBe(FIXED)
    expect(taskPrompt({ kind: "start" }, "todo", "  /  ")).toBe(FIXED)
    expect(taskPrompt({ kind: "start" }, "hold", "")).toBe(`${FIXED}${HELD_NOTE}`)
  })

  it("起動スキルがあれば「/スキル名 ID」にし、保留なら末尾に旨を添える", () => {
    expect(taskPrompt({ kind: "start" }, "todo", "next-task")).toBe("/next-task ABC-1")
    expect(taskPrompt({ kind: "start" }, "hold", "next-task")).toBe(`/next-task ABC-1 ${HELD_NOTE}`)
  })

  it("先頭の / と前後の空白を畳む", () => {
    expect(taskPrompt({ kind: "start" }, "todo", " /next-task ")).toBe("/next-task ABC-1")
  })

  it("使える文字は英数字・-・_・: で、外れる値は未設定として固定の文面にする", () => {
    expect(taskPrompt({ kind: "start" }, "todo", "plugin:next_task-2")).toBe(
      "/plugin:next_task-2 ABC-1",
    )
    expect(taskPrompt({ kind: "start" }, "todo", "next task")).toBe(FIXED)
    expect(taskPrompt({ kind: "start" }, "todo", "next-task; rm")).toBe(FIXED)
    expect(taskPrompt({ kind: "start" }, "todo", "//next-task")).toBe(FIXED)
  })

  it("計画・却下の文面は起動スキルで変わらない", () => {
    expect(taskPrompt({ kind: "plan" }, "draft", "next-task")).toBe(
      taskPrompt({ kind: "plan" }, "draft"),
    )
    expect(taskPrompt({ kind: "drop" }, "draft", "next-task")).toBe(
      taskPrompt({ kind: "drop" }, "draft"),
    )
  })
})

describe("taskRunStandingOf の断り", () => {
  const known = (items: readonly TaskSummaryItem[]): TaskSummaryResult => knownTaskSummary(items)

  it.each([
    ["一覧に無い", known([]), "vanished"],
    ["着手済み", known([fakeTaskItem("ABC-1", { status: "doing" })]), "started"],
    ["済み", known([fakeTaskItem("ABC-1", { status: "done" })]), "finished"],
    [
      "待ちの残る todo",
      known([fakeTaskItem("ABC-1", { dependencies: ["ABC-9"], waitingFor: ["ABC-9"] })]),
      "changed",
    ],
    [
      "待ちの残る保留",
      known([fakeTaskItem("ABC-1", { status: "hold", waitingFor: ["ABC-9"] })]),
      "changed",
    ],
    ["ドラフト", known([fakeTaskItem("ABC-1", { status: "draft" })]), "changed"],
  ])("着手は対象が%sなら断り、対象の ID を添える", (_, tasks, kind) => {
    expect(taskRunStandingOf(taskTarget({ kind: "start" }), tasks)).toEqual({
      kind: "refused",
      refusal: { kind, taskId: "ABC-1" },
    })
  })

  it.each([{ kind: "plan" }, { kind: "drop" }] as const)(
    "$kind は対象がドラフトでなくなると断る",
    (request) => {
      expect(
        taskRunStandingOf(taskTarget(request), known([fakeTaskItem("ABC-1", { status: "todo" })])),
      ).toEqual({ kind: "refused", refusal: { kind: "changed", taskId: "ABC-1" } })
    },
  )

  it("仕分けは計画・却下の順で、最初にドラフトでなくなった ID で断る", () => {
    const tasks = known([
      fakeTaskItem("ABC-1", { status: "draft" }),
      fakeTaskItem("ABC-2", { status: "done" }),
    ])

    expect(taskRunStandingOf(sortTarget(["ABC-1"], [{ id: "ABC-3", reason: "" }]), tasks)).toEqual({
      kind: "refused",
      refusal: { kind: "vanished", taskId: "ABC-3" },
    })
    expect(taskRunStandingOf(sortTarget(["ABC-2"], [{ id: "ABC-3", reason: "" }]), tasks)).toEqual({
      kind: "refused",
      refusal: { kind: "finished", taskId: "ABC-2" },
    })
  })

  it.each([
    ["の子が一覧に無ければ消えた扱い", known([fakeTaskItem("ABC-1")]), "vanished"],
    [
      "に着手できる子が無ければ変わった扱い",
      known([
        fakeTaskItem("ABC-1", {
          epic: { id: "E-1", title: "架空のエピック" },
          loopable: "N",
        }),
      ]),
      "changed",
    ],
  ])("エピックの頼みは、そのエピック%sで断る", (_, tasks, kind) => {
    const target: TaskRunTarget = { kind: "epic", epic: { id: "E-1", title: "架空のエピック" } }

    expect(taskRunStandingOf(target, tasks)).toEqual({
      kind: "refused",
      refusal: { kind, taskId: "E-1" },
    })
  })

  it.each([{ kind: "loading" }, { kind: "unknown" }, { kind: "no-beads" }] as const)(
    "一覧が $kind なら断る",
    (tasks) => {
      expect(taskRunStandingOf(taskTarget({ kind: "start" }), tasks)).toEqual({
        kind: "refused",
        refusal: { kind: "unreadable" },
      })
    },
  )
})
