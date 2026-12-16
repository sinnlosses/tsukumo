import { omit } from "remeda"
import { describe, expect, it } from "vitest"

import {
  compareSideSchema,
  graphBlockSchema,
} from "../../../src/shared/report/report-block-diagram.ts"
import {
  namedWriterBlockSchema,
  parseLeafComponents,
} from "../../../src/shared/report/report-block.ts"

describe("samples の塊", () => {
  const valuesOf = (count: number) => Array.from({ length: count }, (_, index) => index + 1)
  const base = {
    kind: "samples",
    title: "架空の計測",
    values: valuesOf(10),
    unit: "秒",
    label: "架空の待ち時間",
  }
  const samples = (fields: Readonly<Record<string, unknown>>): unknown => ({ ...base, ...fields })
  const read = (fields: Readonly<Record<string, unknown>>) => ({
    ...base,
    axis: "value",
    target: [],
    better: "",
    fold: "",
    aside: "",
    ...fields,
  })
  const goal = { value: 1, label: "目標" }
  const previous = { value: 2, label: "前回" }

  it("3 件と 60 件の値を受け、軸を省くと値の軸・目標を省くと空の並びとして読む", () => {
    expect(
      parseLeafComponents([samples({ values: valuesOf(3) }), samples({ values: valuesOf(60) })]),
    ).toEqual([read({ values: valuesOf(3) }), read({ values: valuesOf(60) })])
  })

  it("1本の目標の object は1件の並びとして読み、2本の並びと測った順の軸はそのまま読む", () => {
    expect(
      parseLeafComponents([
        samples({ target: goal }),
        samples({ axis: "order", target: [goal, previous] }),
      ]),
    ).toEqual([read({ target: [goal] }), read({ axis: "order", target: [goal, previous] })])
  })

  it("外れの向き better の up・down を受ける", () => {
    expect(
      parseLeafComponents([
        samples({ target: goal, better: "up" }),
        samples({ target: goal, better: "down" }),
      ]),
    ).toEqual([read({ target: [goal], better: "up" }), read({ target: [goal], better: "down" })])
  })

  it.each([
    ["語彙の外の better", samples({ better: "left" })],
    ["値が 2 件", samples({ values: valuesOf(2) })],
    ["値が 61 件", samples({ values: valuesOf(61) })],
    ["単位の欠けた形", omit(base, ["unit"])],
    ["軸の名前の欠けた形", omit(base, ["label"])],
    ["空白だけの単位", samples({ unit: "  " })],
    ["空白だけの目標の線の名前", samples({ target: { value: 1, label: " " } })],
    ["語彙の外の軸", samples({ axis: "time" })],
    ["3 本の目標の線", samples({ target: [goal, previous, goal] })],
  ])("%s の塊は落とす", (_, block) => {
    expect(parseLeafComponents([block])).toEqual([])
  })
})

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

describe("graph の source に箱が1つも無いときの差し戻しの文", () => {
  const mermaidStyle = "api --> mailer\nmailer -->|なし| queue"
  const graphBlock = { kind: "graph", direction: "TD", legend: [], source: mermaidStyle }

  const messagesOf = (result: {
    readonly error?: { readonly issues: readonly { readonly message: string }[] }
  }) => result.error?.issues.map((issue) => issue.message) ?? []

  it("Graph は読めなかった行の番号と -> の書き方・mermaid が読めないことを言う", () => {
    const [message] = messagesOf(graphBlockSchema.safeParse(graphBlock))
    expect(message).toContain("1・2 行目")
    expect(message).toContain("A -> B: 語")
    expect(message).toContain("`-->`")
    expect(message).toContain("`-->|語|`")
    expect(message).toContain("`id[名前]`")
    expect(message).not.toContain("mailer")
  })

  it("Compare の graph の側も同じ文で落ちる", () => {
    const [message] = messagesOf(compareSideSchema.safeParse(graphBlock))
    expect(message).toContain("1・2 行目")
    expect(message).toContain("A -> B: 語")
  })
})
