import { describe, expect, it } from "vitest"

import {
  a2uiReportComponentSchema,
  a2uiWrittenComponentSchema,
  type A2uiReportComponent,
  type A2uiWrittenComponent,
} from "../../../src/shared/report/a2ui-report-catalog.ts"
import {
  reevaluatedReportLeaves,
  staticReportComponents,
  writtenReportView,
} from "../../../src/shared/report/report-static-component-list.ts"

function written(...raw: readonly object[]): readonly A2uiWrittenComponent[] {
  return raw.map((item) => a2uiWrittenComponentSchema.parse(item))
}

const slider = {
  id: "p1",
  component: "ParameterSlider",
  name: "n",
  label: "件数",
  min: 0,
  max: 10,
  step: 1,
  initial: 4,
}
const root = { id: "r", component: "Report", children: ["s"], defs: { double: "n * 2" } }
const stat = (value: unknown) => ({ label: "件", value })
const expr = (source: string) => ({ call: "expr", args: { source } })

function collect(components: readonly A2uiReportComponent[]) {
  return components.find((c) => c.component === "Stats")
}

describe("staticReportComponents", () => {
  it("式を持つ Stats が初期値で文字になる", () => {
    const { components } = staticReportComponents(
      written(root, slider, {
        id: "st",
        component: "Stats",
        items: [stat(expr("double")), stat("1"), stat(expr("n + 0.5"))],
      }),
    )
    const stats = collect(components)
    expect(stats?.component === "Stats" && stats.items.map((i) => i.value)).toEqual([
      "8",
      "1",
      "4.5",
    ])
  })

  it("Stats の欄の式が返す小数は、小数1桁に丸めて区切る", () => {
    const { components } = staticReportComponents(
      written({
        id: "st",
        component: "Stats",
        items: [{ ...stat("1"), before: expr("10000 / 3") }, stat("2"), stat("3")],
      }),
    )
    const stats = collect(components)
    expect(stats?.component === "Stats" && stats.items[0]?.before).toBe("3,333.3")
  })

  it("Chart の labels と values が並びになり format が埋まる", () => {
    const { components } = staticReportComponents(
      written(slider, {
        id: "c",
        component: "Chart",
        chartKind: "bar",
        title: { call: "format", args: { template: "n=${n}" } },
        labels: expr('["a", "b"]'),
        series: [{ name: "s", values: expr("[n, n * 2]") }],
        emphasis: expr('["a"]'),
      }),
    )
    const chart = components.find((c) => c.component === "Chart")
    expect(chart).toMatchObject({ title: "n=4", labels: ["a", "b"] })
    expect(chart?.component === "Chart" && chart.series[0]?.values).toEqual([4, 8])
  })

  it.each([
    ["line は系列名と項目を残す", "line", ["架空系列", "a"]],
    ["bar は項目だけを残す", "bar", ["a"]],
  ])("Chart のどの名前にも合わない強調は捨て、図は残す（%s）", (_, chartKind, emphasis) => {
    const { components, droppedIds } = staticReportComponents(
      written({
        id: "c",
        component: "Chart",
        chartKind,
        labels: ["a", "b"],
        series: [{ name: "架空系列", values: [1, 2] }],
        emphasis: ["架空系列", "a", "どこにも無い名前"],
      }),
    )
    expect(droppedIds).toEqual([])
    expect(components).toMatchObject([{ component: "Chart", emphasis }])
  })

  it.each([
    ["項目の名前", '"a"', ["a"]],
    ["どの名前にも合わない字", '"どこにも無い名前"', []],
  ])("Chart の強調の式が文字1つ（%s）を返しても、図は残す", (_, source, emphasis) => {
    const { components, droppedIds } = staticReportComponents(
      written({
        id: "c",
        component: "Chart",
        chartKind: "bar",
        labels: ["a", "b"],
        series: [{ name: "架空系列", values: [1, 2] }],
        emphasis: expr(source),
      }),
    )
    expect(droppedIds).toEqual([])
    expect(components).toMatchObject([{ component: "Chart", emphasis }])
  })

  it("Chart の項目に無い見込みは捨て、図は残す。書かなければ欄を足さない", () => {
    const chart = (id: string, fields: object) => ({
      id,
      component: "Chart",
      chartKind: "bar",
      labels: expr('["a", "b"]'),
      series: [{ name: "架空系列", values: [1, 2] }],
      ...fields,
    })
    const { components, droppedIds } = staticReportComponents(
      written(chart("c", { estimated: ["b", "架空系列"] }), chart("d", {})),
    )

    expect(droppedIds).toEqual([])
    expect(components[0]).toMatchObject({ estimated: ["b"] })
    expect(components[1]).not.toHaveProperty("estimated")
  })

  it("ChartGrid の labels と図ごとの values が並びになり、長さが違う図があれば部品ごと落とす", () => {
    const grid = (second: string) => ({
      id: "g",
      component: "ChartGrid",
      chartKind: "line",
      labels: expr('["a", "b"]'),
      panels: [
        { heading: "甲", series: [{ name: "s", values: expr("[n, n * 2]") }] },
        { heading: "乙", series: [{ name: "s", values: expr(second) }] },
      ],
    })
    const { components } = staticReportComponents(written(slider, grid("[1, n]")))
    const drawn = components.find((c) => c.component === "ChartGrid")
    expect(drawn).toMatchObject({ labels: ["a", "b"] })
    expect(
      drawn?.component === "ChartGrid" && drawn.panels.map((panel) => panel.series[0]?.values),
    ).toEqual([
      [4, 8],
      [1, 4],
    ])
    expect(staticReportComponents(written(slider, grid("[n]"))).droppedIds).toEqual(["g"])
  })

  it("つまみが Paragraph になり defs が外れる", () => {
    const { components } = staticReportComponents(written(root, slider))
    expect(components[0]).not.toHaveProperty("defs")
    expect(components[1]).toMatchObject({ id: "p1", component: "Paragraph", text: "件数: 4" })
  })

  it("Chart の強調と見込みは、桁区切りの有無が違っても項目の側の字で当たる", () => {
    const { components } = staticReportComponents(
      written({
        id: "c",
        component: "Chart",
        chartKind: "bar",
        labels: expr('text([500, 1000], "件")'),
        series: [{ name: "架空系列", values: [1, 2] }],
        emphasis: expr('"1000件"'),
        estimated: ["1000件"],
      }),
    )
    expect(components).toMatchObject([{ emphasis: ["1,000件"], estimated: ["1,000件"] }])
  })

  it("式を持たない一覧は変わらない", () => {
    const plain = [
      a2uiReportComponentSchema.parse({ id: "t", component: "Paragraph", text: "本文" }),
    ]
    expect(staticReportComponents(written(...plain)).components).toEqual(plain)
  })

  it("評価できない部品は含めず id を返す", () => {
    const result = staticReportComponents(
      written(slider, { id: "bad", component: "Paragraph", text: expr("missing") }),
    )
    expect(result.components.map((c) => c.id)).toEqual(["p1"])
    expect(result.droppedIds).toEqual(["bad"])
  })

  it("評価した結果は静的な schema で読めて、含めた部品が全部残る", () => {
    const input = written(
      root,
      slider,
      { id: "a", component: "Paragraph", text: { call: "format", args: { template: "${n}" } } },
      { id: "b", component: "Paragraph", text: "x" },
    )
    const { components } = staticReportComponents(input)
    expect(components.map((c) => c.id)).toEqual(input.map((c) => c.id))
    for (const component of components) {
      expect(a2uiReportComponentSchema.safeParse(component).success).toBe(true)
    }
    const dropped = staticReportComponents([
      ...input,
      ...written({ id: "z", component: "Paragraph", text: expr("nope") }),
    ])
    expect(dropped.components).toHaveLength(input.length)
    expect(dropped.droppedIds).toEqual(["z"])
  })
})

describe("reevaluatedReportLeaves", () => {
  const statValues = (leaf?: ReturnType<typeof reevaluatedReportLeaves>[string]) =>
    leaf?.component.component === "Stats" ? leaf.component.items.map((item) => item.value) : []
  const format = (template: string) => ({ call: "format", args: { template } })
  const chart = (values: string, emphasis: string) => ({
    id: "c",
    component: "Chart",
    chartKind: "bar",
    title: format("n=${n}"),
    labels: ["a", "b", "c"],
    series: [{ name: "s", values: expr(values) }],
    emphasis: expr(emphasis),
  })

  it("振った値で Stats・Paragraph・Chart の強調が変わる", () => {
    const input = written(
      root,
      slider,
      { id: "st", component: "Stats", items: [stat(expr("double")), stat("1"), stat("2")] },
      { id: "p", component: "Paragraph", text: format("件数は ${n}") },
      chart("[n, 5, 6]", '[at(["a", "b", "c"], argmin([n, 5, 6]))]'),
    )
    const leaves = reevaluatedReportLeaves(input, { n: 8 })
    expect(statValues(leaves.st)).toEqual(["16", "1", "2"])
    expect(leaves.p).toMatchObject({ kind: "drawn", component: { text: "件数は 8" } })
    expect(leaves.c).toMatchObject({
      kind: "drawn",
      component: { title: "n=8", series: [{ values: [8, 5, 6] }], emphasis: ["b"] },
    })
    expect(reevaluatedReportLeaves(input, {}).c).toMatchObject({ component: { emphasis: ["a"] } })
  })

  it("0 での割り算と範囲の外の at は「—」になり、ほかの部品は評価される", () => {
    const input = written(
      slider,
      { id: "p", component: "Paragraph", text: format("${10 / (n - 5)}") },
      {
        id: "st",
        component: "Stats",
        items: [stat(expr("at([1, 2], n)")), stat(expr("n * 2")), stat("1")],
      },
      chart("[n, 1, 2]", '[at(["a", "b", "c"], n)]'),
      { id: "plain", component: "Paragraph", text: "式なし" },
    )
    const leaves = reevaluatedReportLeaves(input, { n: 5 })
    expect(leaves.p).toMatchObject({ component: { text: "—" } })
    expect(statValues(leaves.st)).toEqual(["—", "10", "1"])
    expect(leaves.c).toMatchObject({ kind: "chart-failed", component: { title: "n=5" } })
    expect(Object.keys(leaves)).toEqual(["p", "st", "c"])
  })

  it("ChartGrid は1つの図の値が誤れば格子ぜんたいを chart-failed にする", () => {
    const input = written(slider, {
      id: "g",
      component: "ChartGrid",
      chartKind: "bar",
      title: format("n=${n}"),
      labels: ["a", "b"],
      panels: [
        { heading: "甲", series: [{ name: "s", values: [1, 2] }] },
        { heading: "乙", series: [{ name: "s", values: expr("[at([1, 2], n), 3]") }] },
      ],
    })
    expect(reevaluatedReportLeaves(input, { n: 1 }).g).toMatchObject({ kind: "drawn" })
    expect(reevaluatedReportLeaves(input, { n: 5 }).g).toMatchObject({
      kind: "chart-failed",
      component: { title: "n=5", labels: [], panels: [] },
    })
  })
})

describe("writtenReportView", () => {
  it("つまみも式も無い一覧は none、あれば扱いと一覧を持つ", () => {
    expect(
      writtenReportView(written({ id: "t", component: "Paragraph", text: "x" }), "operable"),
    ).toEqual({ kind: "none" })
    const input = written(root, slider)
    expect(writtenReportView(input, "locked")).toEqual({ kind: "locked", components: input })
  })
})
