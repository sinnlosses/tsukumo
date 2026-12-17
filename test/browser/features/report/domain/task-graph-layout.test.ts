import { describe, expect, it } from "vitest"

import {
  TASK_GRAPH_METRICS,
  taskGraphLayoutOf,
} from "../../../../../src/browser/features/report/domain/task-graph-layout.ts"
import type { TaskGraphEdge } from "../../../../../src/shared/report/task-graph-order.ts"

const {
  cardHeight,
  rowGap,
  stackCardHeight,
  bareCardHeight,
  afterRowHeight,
  depthGap,
  trackGap,
  trackInset,
  maxTrackWidth,
} = TASK_GRAPH_METRICS

type Graph = { readonly tasks: readonly string[]; readonly edges: readonly TaskGraphEdge[] }

function chainOf(count: number): Graph {
  const tasks = Array.from({ length: count }, (_, index) => `A-${String(index + 1)}`)
  const edges = tasks.slice(1).map((id, index): TaskGraphEdge => [tasks[index] ?? "", id])
  return { tasks, edges }
}

/** 見比べの題材 p-tasks と同じ形。4 列で、A-2 → A-4 が列を越える。 */
const P_TASKS: Graph = {
  tasks: ["A-1", "A-2", "A-3", "A-4"],
  edges: [
    ["A-1", "A-2"],
    ["A-2", "A-3"],
    ["A-2", "A-4"],
    ["A-3", "A-4"],
  ],
}

const FAN_MIDDLE = Array.from({ length: 10 }, (_, index) => `F-${String(index + 2)}`)

/** 1 → 10 → 1 の扇に、F-1 → F-12 の列を越える対を足した図。通り道が帯の幅の上限を越える。 */
const FAN_WITH_SKIP: Graph = {
  tasks: ["F-1", ...FAN_MIDDLE, "F-12"],
  edges: [
    ...FAN_MIDDLE.map((id): TaskGraphEdge => ["F-1", id]),
    ...FAN_MIDDLE.map((id): TaskGraphEdge => [id, "F-12"]),
    ["F-1", "F-12"],
  ],
}

function columnIdsOf(tasks: readonly string[], edges: readonly TaskGraphEdge[]) {
  const layout = taskGraphLayoutOf({ tasks, edges })
  return layout.columns.map((column) =>
    ("cards" in column ? column.cards : column).map((card) => card.id),
  )
}

function tracksLayoutOf(graph: Graph) {
  const layout = taskGraphLayoutOf(graph)
  if (layout.kind !== "tracks") {
    throw new Error(`配置が ${layout.kind}`)
  }
  return layout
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

  it("対の無いタスクは、列の形では最初の列の末尾に置く", () => {
    expect(columnIdsOf(["B-1", "A-1", "B-2", "A-2"], [["A-1", "A-2"]])).toEqual([
      ["A-1", "B-1", "B-2"],
      ["A-2"],
    ])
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

describe("taskGraphLayoutOf の配置の種類", () => {
  it.each<readonly [string, string, Graph]>([
    ["対が 0 件", "cards", { tasks: ["A-1", "A-2"], edges: [] }],
    ["隣の列だけをつなぐ 3 列", "columns", chainOf(3)],
    [
      "隣の列を越える対",
      "tracks",
      {
        tasks: ["A-1", "A-2", "A-3"],
        edges: [
          ["A-1", "A-2"],
          ["A-2", "A-3"],
          ["A-1", "A-3"],
        ],
      },
    ],
    ["4 列の一本道", "tracks", chainOf(4)],
  ])("%s は %s の形にする", (_, kind, graph) => {
    expect(taskGraphLayoutOf(graph).kind).toBe(kind)
  })
})

describe("taskGraphLayoutOf の列の形", () => {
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
      kind: "columns",
      height,
      columns: [
        {
          cards: [
            { id: "A-1", after: [], merging: false, top: 0, height: cardHeight },
            { id: "A-2", after: [], merging: false, top: second, height: cardHeight },
          ],
          exits: [
            { from: half, to: half },
            { from: second + half, to: half },
            { from: second + half, to: second + half },
          ],
        },
        {
          cards: [
            { id: "A-3", after: ["A-1", "A-2"], merging: false, top: 0, height: cardHeight },
            { id: "A-4", after: ["A-2"], merging: false, top: second, height: cardHeight },
          ],
          exits: [{ from: half, to: middle + half }],
        },
        {
          cards: [{ id: "A-5", after: ["A-3"], merging: false, top: middle, height: cardHeight }],
          exits: [],
        },
      ],
    })
  })
})

describe("taskGraphLayoutOf の列の形の置き場に無いカード", () => {
  it("ID の 1 行の高さで、列の中で中央に寄り、矢印は縮んだカードの縦の中央をつなぐ", () => {
    const layout = taskGraphLayoutOf(chainOf(2), (id) => id !== "A-2")
    if (layout.kind !== "columns") {
      throw new Error(`配置が ${layout.kind}`)
    }

    expect(layout.height).toBe(cardHeight)
    expect(layout.columns[1]?.cards).toEqual([
      {
        id: "A-2",
        after: ["A-1"],
        merging: false,
        top: (cardHeight - bareCardHeight) / 2,
        height: bareCardHeight,
      },
    ])
    expect(layout.columns[0]?.exits).toEqual([{ from: cardHeight / 2, to: cardHeight / 2 }])
  })
})

describe("taskGraphLayoutOf の積む形", () => {
  it("p-tasks と同じ 4 列＋列を越える 1 対は、深さの順に積んだカードと、2 本の通り道を通る 4 本の矢印を持つ", () => {
    const step = stackCardHeight + depthGap
    const half = stackCardHeight / 2
    const inner = 2 * trackGap
    const outer = trackGap

    const merged = stackCardHeight + afterRowHeight
    const mergedHalf = merged / 2

    expect(taskGraphLayoutOf(P_TASKS)).toEqual({
      kind: "tracks",
      height: 3 * step + merged,
      trackWidth: trackInset + 2 * trackGap,
      columns: [
        [{ id: "A-1", after: [], merging: false, top: 0, height: stackCardHeight }],
        [{ id: "A-2", after: ["A-1"], merging: false, top: step, height: stackCardHeight }],
        [{ id: "A-3", after: ["A-2"], merging: false, top: 2 * step, height: stackCardHeight }],
        [{ id: "A-4", after: ["A-2", "A-3"], merging: true, top: 3 * step, height: merged }],
      ],
      routes: [
        { x: inner, from: half + half / 2, to: step + half / 2 },
        { x: inner, from: step + half + (half * 2) / 3, to: 2 * step + half / 2 },
        { x: outer, from: step + half + half / 3, to: 3 * step + (mergedHalf * 2) / 3 },
        { x: inner, from: 2 * step + half + half / 2, to: 3 * step + mergedHalf / 3 },
      ],
    })
  })

  it("孤立したタスクは対のあるタスクより後ろに積まれ、先頭のタスクからの通り道の区間に入らない", () => {
    const layout = tracksLayoutOf({
      tasks: ["T-1", "T-7", "T-8", "T-9", "T-2", "T-3", "T-4"],
      edges: [
        ["T-1", "T-2"],
        ["T-2", "T-3"],
        ["T-1", "T-3"],
        ["T-3", "T-4"],
      ],
    })
    const order = layout.columns.flat().map((card) => card.id)
    const top = (id: string) => layout.columns.flat().find((card) => card.id === id)?.top ?? 0

    expect(order).toEqual(["T-1", "T-2", "T-3", "T-4", "T-7", "T-8", "T-9"])
    expect(top("T-7")).toBeGreaterThan(top("T-4"))
    expect(Math.max(...layout.routes.map((route) => route.to))).toBeLessThan(top("T-7"))
  })

  it("同じ深さのカードは行の間隔で、深さが変わる所は深さの間隔で積む", () => {
    const layout = tracksLayoutOf({
      tasks: ["A-1", "A-2", "A-3", "A-4", "A-5"],
      edges: [
        ["A-1", "A-3"],
        ["A-2", "A-3"],
        ["A-3", "A-4"],
        ["A-4", "A-5"],
      ],
    })

    const merged = stackCardHeight + afterRowHeight

    expect(layout.columns.flat().map((card) => card.top)).toEqual([
      0,
      stackCardHeight + rowGap,
      2 * stackCardHeight + rowGap + depthGap,
      2 * stackCardHeight + merged + rowGap + 2 * depthGap,
      3 * stackCardHeight + merged + rowGap + 3 * depthGap,
    ])
    expect(layout.height).toBe(4 * stackCardHeight + merged + rowGap + 3 * depthGap)
  })

  it("置き場に無い ID のカードは ID の 1 行の高さで、下のカードの位置と矢印の端がその高さに合う", () => {
    const layout = tracksLayoutOf(chainOf(4))
    const unlisted = taskGraphLayoutOf(chainOf(4), (id) => id !== "A-2")
    if (unlisted.kind !== "tracks") {
      throw new Error(`配置が ${unlisted.kind}`)
    }
    const [first, second, third] = unlisted.columns.flat()

    expect(layout.columns.flat().map((card) => card.height)).toEqual(Array(4).fill(stackCardHeight))
    expect(second?.height).toBe(bareCardHeight)
    expect(third?.top).toBe((second?.top ?? 0) + bareCardHeight + depthGap)
    expect(unlisted.routes[1]).toMatchObject({
      from: (second?.top ?? 0) + bareCardHeight / 2 + bareCardHeight / 4,
      to: (third?.top ?? 0) + stackCardHeight / 4,
    })
    expect(first?.height).toBe(stackCardHeight)
  })

  it("入ってくる対が 1 つのカードは高くならず、2 つ以上の合流だけ「先に済ませる」の行の分だけ高い", () => {
    const layout = tracksLayoutOf(P_TASKS)

    expect(layout.columns.flat().map((card) => card.height)).toEqual([
      stackCardHeight,
      stackCardHeight,
      stackCardHeight,
      stackCardHeight + afterRowHeight,
    ])
  })

  it("置き場に無い合流のカードは、ID の 1 行に「先に済ませる」の行を足した高さにする", () => {
    const layout = taskGraphLayoutOf(P_TASKS, (id) => id !== "A-4")
    if (layout.kind !== "tracks") {
      throw new Error(`配置が ${layout.kind}`)
    }

    expect(layout.columns.flat().at(-1)?.height).toBe(bareCardHeight + afterRowHeight)
  })

  it("12 件の一本道は 12 段に積み、11 本の矢印を 1 本の通り道に通す", () => {
    const layout = tracksLayoutOf(chainOf(12))

    expect(layout.columns).toHaveLength(12)
    expect(layout.routes).toHaveLength(11)
    expect(layout.trackWidth).toBe(trackInset + trackGap)
    expect(new Set(layout.routes.map((route) => route.x))).toEqual(new Set([trackGap]))
  })

  it("通り道が多い図は、通り道の間隔を詰めて帯の幅を上限に収める", () => {
    const layout = tracksLayoutOf(FAN_WITH_SKIP)
    const tracks = new Set(layout.routes.map((route) => route.x)).size

    expect(tracks * trackGap).toBeGreaterThan(maxTrackWidth - trackInset)
    expect(layout.trackWidth).toBeCloseTo(maxTrackWidth)
  })

  it.each<readonly [string, Graph]>([
    ["p-tasks と同じ 4 列＋列を越える 1 対", P_TASKS],
    [
      "5 列＋列を越える 1 対",
      {
        tasks: ["A-1", "A-2", "A-3", "A-4", "A-5"],
        edges: [
          ["A-1", "A-2"],
          ["A-2", "A-3"],
          ["A-3", "A-4"],
          ["A-4", "A-5"],
          ["A-2", "A-4"],
        ],
      },
    ],
    ["12 件の一本道", chainOf(12)],
    ["12 件の扇に列を越える対を足した図", FAN_WITH_SKIP],
  ])(
    "%s の矢印は、カードの左の帯だけを通り、元のカードの下半分から先のカードの上半分へつなぎ、同じ通り道で重ならない",
    (_, graph) => {
      const layout = tracksLayoutOf(graph)
      const cards = layout.columns.flat()
      const sourceAt = (y: number) =>
        cards.find((card) => card.top + card.height / 2 < y && y < card.top + card.height)?.id
      const targetAt = (y: number) =>
        cards.find((card) => card.top < y && y < card.top + card.height / 2)?.id
      const pairsOf = (pairs: readonly (readonly (string | undefined)[])[]) =>
        pairs.map((pair) => pair.join(" → ")).toSorted()

      expect(
        pairsOf(layout.routes.map((route) => [sourceAt(route.from), targetAt(route.to)])),
      ).toEqual(pairsOf(graph.edges))
      expect(layout.trackWidth).toBeLessThanOrEqual(maxTrackWidth)
      for (const route of layout.routes) {
        expect(route.x).toBeGreaterThan(0)
        expect(route.x).toBeLessThanOrEqual(layout.trackWidth - trackInset)
      }
      for (const [index, route] of layout.routes.entries()) {
        for (const other of layout.routes.slice(index + 1)) {
          const apart = route.to < other.from || other.to < route.from
          expect(route.x !== other.x || apart).toBe(true)
        }
      }
    },
  )
})
