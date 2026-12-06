import { describe, expect, it } from "vitest"

import {
  TASK_GRAPH_METRICS,
  taskGraphLayoutOf,
} from "../../../../../src/browser/features/report/domain/task-graph-layout.ts"
import type { TaskGraphEdge } from "../../../../../src/shared/report/task-graph-order.ts"

const { cardHeight, rowGap } = TASK_GRAPH_METRICS

function columnIdsOf(tasks: readonly string[], edges: readonly TaskGraphEdge[]) {
  const layout = taskGraphLayoutOf({ tasks, edges })
  return layout.columns.map((column) =>
    ("cards" in column ? column.cards : column).map((card) => card.id),
  )
}

describe("taskGraphLayoutOf の列", () => {
  it("列は前の最長の連鎖の長さで、同じ列の中は書いた順に並ぶ", () => {
    expect(
      columnIdsOf(
        ["A-4", "A-1", "A-3", "A-2"],
        [
          ["A-1", "A-3"],
          ["A-2", "A-3"],
          ["A-3", "A-4"],
          ["A-1", "A-2"],
        ],
      ),
    ).toEqual([["A-1"], ["A-2"], ["A-3"], ["A-4"]])
  })

  it("対の向きを逆にすると列が入れ替わる", () => {
    expect(columnIdsOf(["A-1", "A-2"], [["A-1", "A-2"]])).toEqual([["A-1"], ["A-2"]])
    expect(columnIdsOf(["A-1", "A-2"], [["A-2", "A-1"]])).toEqual([["A-2"], ["A-1"]])
  })

  it("対が 0 件なら 1 列に全部を書いた順で並べ、矢印を描かない形にする", () => {
    const layout = taskGraphLayoutOf({ tasks: ["A-1", "A-2", "A-3"], edges: [] })

    expect(layout).toEqual({
      kind: "cards",
      columns: [
        [
          { id: "A-1", after: [] },
          { id: "A-2", after: [] },
          { id: "A-3", after: [] },
        ],
      ],
    })
  })

  it("12 件の一本道は 12 列になり、矢印を描かない形にする", () => {
    const tasks = Array.from({ length: 12 }, (_, index) => `A-${String(index + 1)}`)
    const edges = tasks.slice(1).map((id, index): TaskGraphEdge => [tasks[index] ?? "", id])
    const layout = taskGraphLayoutOf({ tasks, edges })

    expect(layout.kind).toBe("cards")
    expect(layout.columns).toHaveLength(12)
  })

  it("先に済ませる ID は、書き手の対の前を書いた順で持ち、同じ対の重複は 1 つにする", () => {
    const layout = taskGraphLayoutOf({
      tasks: ["A-2", "A-1", "A-3"],
      edges: [
        ["A-1", "A-3"],
        ["A-2", "A-3"],
        ["A-1", "A-3"],
      ],
    })

    expect(layout.columns.at(-1)).toMatchObject({
      cards: [{ id: "A-3", after: ["A-2", "A-1"] }],
    })
  })
})

describe("taskGraphLayoutOf の矢印", () => {
  it.each<readonly [string, readonly string[], readonly TaskGraphEdge[]]>([
    [
      "隣の列を越える対",
      ["A-1", "A-2", "A-3"],
      [
        ["A-1", "A-2"],
        ["A-2", "A-3"],
        ["A-1", "A-3"],
      ],
    ],
    [
      "4 列",
      ["A-1", "A-2", "A-3", "A-4"],
      [
        ["A-1", "A-2"],
        ["A-2", "A-3"],
        ["A-3", "A-4"],
      ],
    ],
    ["対が 0 件", ["A-1", "A-2"], []],
  ])("%s は矢印を描かない形にする", (_, tasks, edges) => {
    expect(taskGraphLayoutOf({ tasks, edges }).kind).toBe("cards")
  })

  it("隣の列だけをつなぐ 3 列は、列を上下の中央に寄せたカードの位置と、カードの縦の中央をつなぐ矢印を持つ", () => {
    const layout = taskGraphLayoutOf({
      tasks: ["A-1", "A-2", "A-3", "A-4", "A-5"],
      edges: [
        ["A-1", "A-3"],
        ["A-2", "A-3"],
        ["A-2", "A-4"],
        ["A-3", "A-5"],
      ],
    })
    const second = cardHeight + rowGap
    const half = cardHeight / 2
    const height = 2 * cardHeight + rowGap
    const middle = (height - cardHeight) / 2

    expect(layout).toEqual({
      kind: "arrows",
      height,
      columns: [
        {
          cards: [
            { id: "A-1", after: [], top: 0 },
            { id: "A-2", after: [], top: second },
          ],
          exits: [
            { from: half, to: half },
            { from: second + half, to: half },
            { from: second + half, to: second + half },
          ],
        },
        {
          cards: [
            { id: "A-3", after: ["A-1", "A-2"], top: 0 },
            { id: "A-4", after: ["A-2"], top: second },
          ],
          exits: [{ from: half, to: middle + half }],
        },
        { cards: [{ id: "A-5", after: ["A-3"], top: middle }], exits: [] },
      ],
    })
  })
})
