import { describe, expect, it } from "vitest"

import { taskMilestoneOf } from "../../../../src/server/achievement/core/done-task.ts"

describe("taskMilestoneOf", () => {
  it("渡した順に依らず、閉じた時刻の順に足していって刻みに届いたタスクを返す", () => {
    const items = [
      { id: "t-1", closedAtEpochMilliseconds: 200 },
      { id: "t-9", closedAtEpochMilliseconds: 100 },
    ]

    expect(taskMilestoneOf(items, 248)).toEqual({ count: 250, taskId: "t-1" })
  })

  it("刻みに届かなければ undefined", () => {
    const items = [{ id: "t-1", closedAtEpochMilliseconds: 100 }]

    expect(taskMilestoneOf(items, 100)).toBeUndefined()
  })

  it("1日に複数の刻みをまたいだら、最後にまたいだものだけ返す", () => {
    const items = Array.from({ length: 260 }, (_, index) => ({
      id: `t-${String(index + 1)}`,
      closedAtEpochMilliseconds: index,
    }))

    expect(taskMilestoneOf(items, 248)).toEqual({ count: 500, taskId: "t-252" })
  })
})
