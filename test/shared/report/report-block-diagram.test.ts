import { omit } from "remeda"
import { describe, expect, it } from "vitest"

import {
  namedWriterBlockSchema,
  parseLeafComponents,
} from "../../../src/shared/report/report-block.ts"

describe("taskGraph の塊", () => {
  const graph = {
    kind: "taskGraph",
    title: "架空の登録",
    tasks: ["A-1", "A-2", "A-3"],
    edges: [
      ["A-1", "A-2"],
      ["A-2", "A-3"],
    ],
  }
  const blocksOf = (block: unknown) => parseLeafComponents([block])
  const issuePathsOf = (block: unknown) =>
    namedWriterBlockSchema.safeParse(block).error?.issues.map((issue) => issue.path)
  const idsOf = (count: number) =>
    Array.from({ length: count }, (_, index) => `A-${String(index + 1)}`)

  it("依存の対を省いた形と空の並びの形を受け、省いた形は空の並びとして読む", () => {
    expect(blocksOf(omit(graph, ["edges"]))).toEqual([{ ...graph, edges: [], fold: "", aside: "" }])
    expect(blocksOf({ ...graph, edges: [] })).toHaveLength(1)
  })

  it("ID が 2 件と 12 件の形は受け、1 件と 13 件の形は落とす", () => {
    expect(blocksOf({ ...graph, tasks: idsOf(2), edges: [] })).toHaveLength(1)
    expect(blocksOf({ ...graph, tasks: idsOf(12), edges: [] })).toHaveLength(1)
    expect(blocksOf({ ...graph, tasks: idsOf(1), edges: [] })).toEqual([])
    expect(blocksOf({ ...graph, tasks: idsOf(13), edges: [] })).toEqual([])
  })

  it("重複した ID は、重なった件の位置で落とす", () => {
    expect(issuePathsOf({ ...graph, tasks: ["A-1", "A-2", "A-1"], edges: [] })).toEqual([
      ["tasks", 2],
    ])
  })

  it("並びに無い ID を指す対は、その対の位置で落とす", () => {
    expect(
      issuePathsOf({
        ...graph,
        edges: [
          ["A-1", "A-2"],
          ["A-2", "A-9"],
        ],
      }),
    ).toEqual([["edges", 1]])
  })

  it("自分自身への対は、その対の位置で落とす", () => {
    expect(issuePathsOf({ ...graph, edges: [["A-2", "A-2"]] })).toEqual([["edges", 0]])
  })

  it.each([
    [
      "2 件の輪",
      [
        ["A-1", "A-2"],
        ["A-2", "A-1"],
      ],
    ],
    [
      "3 件の輪",
      [
        ["A-1", "A-2"],
        ["A-2", "A-3"],
        ["A-3", "A-1"],
      ],
    ],
  ])("%s の依存は edges の位置で落とす", (_, edges) => {
    expect(issuePathsOf({ ...graph, edges })).toEqual([["edges"]])
  })

  it("同じ対の重複は落とさない", () => {
    expect(
      blocksOf({
        ...graph,
        edges: [
          ["A-1", "A-2"],
          ["A-1", "A-2"],
        ],
      }),
    ).toHaveLength(1)
  })
})
