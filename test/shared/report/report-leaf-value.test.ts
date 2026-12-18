import { entries, omit } from "remeda"
import { describe, expect, it } from "vitest"

import { LEAF_COMPONENT_KINDS } from "../../../src/shared/report/a2ui-report-catalog.ts"
import { plotBlockSchema } from "../../../src/shared/report/figure-grammar.ts"
import { LEAF_COMPONENTS } from "../../../src/shared/report/leaf-component-table.ts"
import { PART_EXAMPLES } from "../../../src/shared/report/part-example-list.ts"
import { type LeafComponent, parseLeafComponents } from "../../../src/shared/report/report-block.ts"
import {
  reportLeafLayoutOf,
  type ReportLeafLayout,
} from "../../../src/shared/report/report-leaf-value.ts"
import { reportMarkdownText, section } from "../../fixture/report-markdown.ts"

const memo = (text: string, aside = ""): LeafComponent => ({
  kind: "note",
  tone: "memo",
  text,
  fold: "",
  aside,
})

const table = (
  extra: Partial<Extract<LeafComponent, { readonly kind: "table" }>> = {},
): LeafComponent => ({
  kind: "table",
  title: "架空の表",
  columns: ["架空の列"],
  rows: [["架空の値"]],
  rest: "",
  fold: "",
  aside: "",
  ...extra,
})

const plotOf = (relation: string, data: unknown[], form?: string): LeafComponent =>
  plotBlockSchema.parse({
    kind: "plot",
    question: "架空の題 3 件",
    data,
    relation,
    ...(form === undefined ? {} : { form }),
  })

const labels = ["甲", "乙", "丙", "丁", "戊"]
const barPlot = () =>
  plotOf("part", [
    { name: "工程", type: "N", values: labels },
    { name: "分", type: "Q", values: [4, 31, 12, 9, 3] },
  ])
const tablePlot = () =>
  plotOf(
    "compare",
    [
      { name: "項目", type: "N", values: ["甲", "乙", "丙"] },
      { name: "分", type: "Q", values: [4, 31, 12] },
    ],
    "bullet",
  )

const reportLeafValues = (
  sections: Parameters<typeof reportLeafLayoutOf>[0],
): ReportLeafLayout["values"] => reportLeafLayoutOf(sections).values

describe("reportLeafLayoutOf", () => {
  it("図と表の番号は節をまたいで通しで数え、題の無い塊は番号を持たない", () => {
    const values = reportLeafValues([
      section([table(), reportMarkdownText("架空の本文。"), table({ fold: "架空の畳み" })]),
      section([
        { kind: "mermaid", title: "", source: "flowchart TD\n  A --> B", fold: "", aside: "" },
        table(),
      ]),
    ])

    expect(values.map((blocks) => blocks.map((value) => value.captionNumber))).toEqual([
      [{ kind: "table", ordinal: 1 }, { kind: "none" }, { kind: "table", ordinal: 2 }],
      [
        { kind: "figure", ordinal: 1 },
        { kind: "table", ordinal: 3 },
      ],
    ])
  })

  it.each(entries(LEAF_COMPONENT_KINDS))(
    "内容部品の表の %s（kind %s）の例は、表の caption の種類の番号を取る。none は番号を持たない",
    (component, kind) => {
      const { caption } = LEAF_COMPONENTS[component]
      const blocks = parseLeafComponents([
        { kind, ...omit(PART_EXAMPLES[component][0], ["id", "component"]) },
      ])

      const [values] = reportLeafValues([section(blocks)])

      expect(values?.map((value) => value.captionNumber)).toEqual([
        caption === "none" ? { kind: "none" } : { kind: caption, ordinal: 1 },
      ])
    },
  )

  it.each([
    ["quote", { kind: "quote", text: "架空の一文", source: "" }],
    [
      "descriptionList",
      { kind: "descriptionList", items: [{ term: "架空の名前", description: "架空の値" }] },
    ],
    [
      "trace",
      { kind: "trace", items: [{ title: "架空の手", status: "ok", supplement: "", output: "" }] },
    ],
  ] as const)("%s の aside は欄外注になり、図表番号は付かない", (_, leaf) => {
    const [blocks] = reportLeafValues([section([{ ...leaf, fold: "", aside: "架空の出どころ" }])])

    expect(blocks?.[0]?.captionNumber).toEqual({ kind: "none" })
    expect(blocks?.[0]?.gutterNotes).toEqual([{ label: "", text: "架空の出どころ" }])
  })

  it("memo の欄外注は直前の内容部品へ寄り、memo 自身は寄せたことだけを持つ。セクションの最初の memo は自分で持つ", () => {
    const [first, second] = reportLeafValues([
      section([
        memo("架空の頭の覚え書き。"),
        table({ aside: "架空の出典" }),
        memo("架空の覚え書き。"),
      ]),
      section([reportMarkdownText("架空の本文。"), memo("架空の別の覚え書き。", "架空の補足")]),
    ])

    expect(first?.map((value) => [value.mergedIntoPrevious, value.gutterNotes])).toEqual([
      [false, [{ label: "メモ", text: "架空の頭の覚え書き。" }]],
      [
        false,
        [
          { label: "", text: "架空の出典" },
          { label: "メモ", text: "架空の覚え書き。" },
        ],
      ],
      [true, []],
    ])
    expect(second?.[0]?.gutterNotes).toEqual([
      { label: "メモ", text: "架空の別の覚え書き。" },
      { label: "", text: "架空の補足" },
    ])
  })

  it("表の札の色は、その表が使う字だけを、レポート全体の出現順で割り当てる", () => {
    const [blocks] = reportLeafValues([
      section([
        table({ rows: [[{ tag: "甲" }], [{ tag: "乙" }]] }),
        table({ rows: [[{ tag: "丙" }], [{ tag: "甲" }]] }),
        reportMarkdownText("架空の本文。"),
      ]),
    ])

    expect(blocks?.map((value) => value.tagTones)).toEqual([
      { 甲: "tag-1", 乙: "tag-2" },
      { 甲: "tag-1", 丙: "tag-3" },
      {},
    ])
  })

  it("plot の番号の種類は描く形に合わせる（グラフは図、表に落ちたものは表）", () => {
    const [blocks] = reportLeafValues([section([barPlot(), tablePlot(), barPlot(), table()])])

    expect(blocks?.map((value) => value.captionNumber)).toEqual([
      { kind: "figure", ordinal: 1 },
      { kind: "table", ordinal: 1 },
      { kind: "figure", ordinal: 2 },
      { kind: "table", ordinal: 2 },
    ])
  })

  it("題を持つ決定の一覧は、表の通し番号を取る", () => {
    const decisions: LeafComponent = {
      kind: "decisions",
      title: "架空の決定",
      items: [
        {
          topic: "架空の論点",
          adopted: { mark: "", name: "架空の決定" },
          reason: "架空の理由",
          by: "user",
          rejected: [],
        },
      ],
      fold: "",
      aside: "",
    }

    const [blocks] = reportLeafValues([section([table(), decisions, barPlot()])])

    expect(blocks?.map((value) => value.captionNumber)).toEqual([
      { kind: "table", ordinal: 1 },
      { kind: "table", ordinal: 2 },
      { kind: "figure", ordinal: 1 },
    ])
  })

  it("題を持つ確認済みの場面は、図の通し番号を取る", () => {
    const shots: LeafComponent = {
      kind: "shots",
      title: "架空の場面",
      items: [
        { path: "架空/wide.png", label: "架空の広い幅", width: 1400, status: "ok" },
        { path: "架空/narrow.png", label: "架空の狭い幅", width: 390, status: "ok" },
      ],
      fold: "",
      aside: "",
    }

    const [blocks] = reportLeafValues([section([table(), shots, barPlot()])])

    expect(blocks?.map((value) => value.captionNumber)).toEqual([
      { kind: "table", ordinal: 1 },
      { kind: "figure", ordinal: 1 },
      { kind: "figure", ordinal: 2 },
    ])
  })

  it("題を持つ計測値の分布は、図の通し番号を取る", () => {
    const samples: LeafComponent = {
      kind: "samples",
      title: "架空の計測",
      values: [1.2, 1.4, 1.3],
      unit: "秒",
      label: "架空の待ち時間",
      axis: "value",
      target: [],
      better: "",
      fold: "",
      aside: "",
    }

    const [blocks] = reportLeafValues([section([table(), samples, barPlot()])])

    expect(blocks?.map((value) => value.captionNumber)).toEqual([
      { kind: "table", ordinal: 1 },
      { kind: "figure", ordinal: 1 },
      { kind: "figure", ordinal: 2 },
    ])
  })

  it("題を持つ原因の連鎖は、図の通し番号を取る", () => {
    const causeChain: LeafComponent = {
      kind: "causeChain",
      title: "架空の原因",
      symptom: { text: "架空の症状", evidence: "架空の記録" },
      links: [
        { text: "架空の原因", evidence: "架空の根拠", certainty: "confirmed", howToVerify: "" },
      ],
      ruledOut: [],
      fold: "",
      aside: "",
    }

    const [blocks] = reportLeafValues([section([table(), causeChain, barPlot()])])

    expect(blocks?.map((value) => value.captionNumber)).toEqual([
      { kind: "table", ordinal: 1 },
      { kind: "figure", ordinal: 1 },
      { kind: "figure", ordinal: 2 },
    ])
  })

  it("主役の欄に置ける問いごとの所見（Claims）は題を持たず、図の通し番号を取らない", () => {
    const findings: LeafComponent = {
      kind: "claims",
      items: [
        {
          question: "架空の問い?",
          claim: "架空の所見",
          certainty: "confirmed",
          basis: "",
          howToVerify: "",
          source: "`架空.ts:3`",
        },
      ],
      fold: "",
      aside: "",
    }

    const [blocks] = reportLeafValues([section([findings, barPlot()])])

    expect(blocks?.map((value) => value.captionNumber)).toEqual([
      { kind: "none" },
      { kind: "figure", ordinal: 1 },
    ])
  })

  it("停止の状況は題を持たず、図の通し番号を取らない", () => {
    const halt: LeafComponent = {
      kind: "haltPoint",
      stoppedAt: "架空の停止位置",
      cause: "架空の原因",
      evidence: "架空の根拠",
      kept: [],
      reverted: [],
      needs: "架空の再開の条件",
      steps: [],
      fold: "",
      aside: "",
    }

    const [blocks] = reportLeafValues([section([halt, barPlot()])])

    expect(blocks?.map((value) => value.captionNumber)).toEqual([
      { kind: "none" },
      { kind: "figure", ordinal: 1 },
    ])
  })

  it("レビューの指摘は題を持ち、図の通し番号を取る", () => {
    const review: LeafComponent = {
      kind: "reviewFindings",
      title: "架空のレビュー",
      items: [
        {
          severity: "major",
          title: "架空の指摘",
          location: "架空.ts:1",
          detail: "",
          reproduction: "",
          state: "open",
        },
      ],
      dismissed: [],
      fold: "",
      aside: "",
    }

    const [blocks] = reportLeafValues([section([review, barPlot()])])

    expect(blocks?.map((value) => value.captionNumber)).toEqual([
      { kind: "figure", ordinal: 1 },
      { kind: "figure", ordinal: 2 },
    ])
  })

  it("タスクの依存図は題を持ち、図の通し番号を取る", () => {
    const taskGraph: LeafComponent = {
      kind: "taskGraph",
      title: "架空の登録の依存",
      tasks: ["A-1", "A-2"],
      edges: [["A-1", "A-2"]],
      fold: "",
      aside: "",
    }

    const [blocks] = reportLeafValues([section([taskGraph, barPlot()])])

    expect(blocks?.map((value) => value.captionNumber)).toEqual([
      { kind: "figure", ordinal: 1 },
      { kind: "figure", ordinal: 2 },
    ])
  })

  it("題を持つ選択肢の比較は、図の通し番号を取る", () => {
    const optionCompare: LeafComponent = {
      kind: "optionCompare",
      title: "架空の保存先の2案",
      options: [
        { name: "案A", summary: "架空の要旨", picture: "", verdict: "recommend" },
        { name: "案B", summary: "架空の要旨", picture: "" },
      ],
      criteria: [{ name: "架空の観点", values: ["架空の値", "架空の値"] }],
      fold: "",
      aside: "",
    }

    const [blocks] = reportLeafValues([section([barPlot(), optionCompare, table()])])

    expect(blocks?.map((value) => value.captionNumber)).toEqual([
      { kind: "figure", ordinal: 1 },
      { kind: "figure", ordinal: 2 },
      { kind: "table", ordinal: 1 },
    ])
  })
})
