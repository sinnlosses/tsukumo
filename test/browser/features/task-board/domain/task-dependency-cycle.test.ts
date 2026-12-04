import { describe, expect, it } from "vitest"

import { cyclicTaskIds } from "../../../../../src/browser/features/task-board/domain/task-dependency-cycle.ts"
import type { TaskSummaryItem } from "../../../../../src/shared/repository/task-summary.ts"
import { fakeTaskItem } from "../../../../fixture/session-state.ts"

// フィクスチャはすべて手で書いた架空のタスク（実物のタスクファイルは使わない）。

function waiting(id: string, ...waitingFor: readonly string[]): TaskSummaryItem {
  return fakeTaskItem(id, { dependencies: waitingFor, waitingFor })
}

function sorted(ids: ReadonlySet<string>): readonly string[] {
  return [...ids].toSorted()
}

describe("cyclicTaskIds", () => {
  it("互いを待つ2件の輪は、2件とも当たる", () => {
    expect(sorted(cyclicTaskIds([waiting("C-1", "C-2"), waiting("C-2", "C-1")]))).toEqual([
      "C-1",
      "C-2",
    ])
  })

  it("3件で回る輪は、3件とも当たる", () => {
    expect(
      sorted(cyclicTaskIds([waiting("C-1", "C-2"), waiting("C-2", "C-3"), waiting("C-3", "C-1")])),
    ).toEqual(["C-1", "C-2", "C-3"])
  })

  it("自分を待つタスクは当たる", () => {
    expect(sorted(cyclicTaskIds([waiting("C-1", "C-1"), waiting("C-2")]))).toEqual(["C-1"])
  })

  it("輪にならない待ちの連なりは当たらない", () => {
    expect(
      sorted(cyclicTaskIds([waiting("C-1", "C-2"), waiting("C-2", "C-3"), waiting("C-3")])),
    ).toEqual([])
  })

  it("輪へ向かって待つだけのタスクは当たらず、輪の側だけが当たる", () => {
    expect(
      sorted(cyclicTaskIds([waiting("C-1", "C-2"), waiting("C-2", "C-1"), waiting("C-3", "C-1")])),
    ).toEqual(["C-1", "C-2"])
  })
})
