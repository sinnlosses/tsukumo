import { describe, expect, it } from "vitest"

import {
  reportRejectionText,
  reportViolations,
} from "../../../../../src/server/report/core/rules/report-violation.ts"
import type { LeafComponent } from "../../../../../src/shared/report/report-block.ts"
import { draft, kinds } from "../../../../fixture/report-draft-block.ts"

describe("reportViolations", () => {
  describe("表の行の長さは columns と揃える", () => {
    it("セルの数が揃わない行のある表は違反", () => {
      const table: LeafComponent = {
        kind: "table",
        title: "架空の表",
        columns: ["列", "値"],
        rows: [["a", "1"], ["b"]],
        rest: "",
        legend: [],
        fold: "",
        aside: "",
      }
      expect(reportViolations(draft([table]))).toEqual([{ kind: "ragged-table", count: 1 }])
    })

    it("強調の行 { cells, emphasis } でもセルの数がずれれば違反で、揃っていれば違反でない", () => {
      const tableOf = (
        second: Extract<LeafComponent, { readonly kind: "table" }>["rows"][number],
      ) =>
        ({
          kind: "table",
          title: "架空の表",
          columns: ["列", "値"],
          rows: [["a", { tag: "x" }], second],
          rest: "",
          legend: [],
          fold: "",
          aside: "",
        }) satisfies LeafComponent
      expect(reportViolations(draft([tableOf({ cells: ["b"], emphasis: true })]))).toEqual([
        { kind: "ragged-table", count: 1 },
      ])
      expect(reportViolations(draft([tableOf({ cells: ["b", "2"], emphasis: true })]))).toEqual([])
    })

    it("detail だけの行は強調に数えない", () => {
      const table: LeafComponent = {
        kind: "table",
        title: "架空の表",
        columns: ["列", "値"],
        rows: Array.from({ length: 5 }, () => ({ cells: ["a", "1"], detail: "架空の中身" })),
        rest: "",
        legend: [],
        fold: "",
        aside: "",
      }
      expect(reportViolations(draft([table]))).toEqual([])
    })
  })

  describe("表の札の色は凡例に書く", () => {
    const toned = (
      rows: Extract<LeafComponent, { readonly kind: "table" }>["rows"],
      legend: Extract<LeafComponent, { readonly kind: "table" }>["legend"],
    ): LeafComponent => ({
      kind: "table",
      title: "架空の表",
      columns: ["名前", "分類"],
      rows,
      rest: "",
      legend,
      fold: "",
      aside: "",
    })

    it("凡例に無い色の字を、何個目の表のどの tone かだけで言って差し戻す", () => {
      const report = draft([
        toned([["架空のA", { tag: "架空の秘密", tone: "a" }]], [{ tone: "a", label: "層" }]),
        toned(
          [
            ["架空のB", { tag: "架空の秘密", tone: "b" }],
            ["架空のC", { tag: "架空の秘密", tone: "b" }],
            ["架空のD", { tag: "架空の秘密", tone: "c" }],
          ],
          [{ tone: "c", label: "線" }],
        ),
      ])
      const violations = reportViolations(report)

      expect(violations).toEqual([
        { kind: "unlegended-table-tone", count: 1, faults: [{ block: 2, tone: "b" }] },
      ])
      expect(reportRejectionText(violations)).toContain(
        "`Table` の `tag` のセルの `tone` が `legend` に無い（2個目の b）。`legend` に `tone` と名前を追加するか、`tone` を削除して1色にする（色だけで意味を言わない）",
      )
      expect(reportRejectionText(violations)).not.toContain("架空の秘密")
    })

    it("色の字の無い札・使われない凡例の項目・凡例の無い表の字だけの札は差し戻さない", () => {
      expect(
        reportViolations(
          draft([
            toned([["架空のA", { tag: "甲" }]], []),
            toned(
              [["架空のB", { tag: "乙", tone: "a" }]],
              [
                { tone: "a", label: "層" },
                { tone: "e", label: "使わない" },
              ],
            ),
          ]),
        ),
      ).toEqual([])
    })
  })

  describe("セルが文の列になっている表", () => {
    const cells = (length: number) => "あ".repeat(length)
    const tableWith = (
      columns: readonly string[],
      rows: Extract<LeafComponent, { readonly kind: "table" }>["rows"],
    ): LeafComponent => ({
      kind: "table",
      title: "架空の表",
      columns,
      rows,
      rest: "",
      legend: [],
      fold: "",
      aside: "",
    })
    const twoColumns = (rows: Extract<LeafComponent, { readonly kind: "table" }>["rows"]) =>
      tableWith(["名前", "説明"], rows)

    it.each([
      [
        "35字ちょうどの平均",
        twoColumns([
          ["a", cells(35)],
          ["b", cells(35)],
        ]),
        ["sentence-table"],
      ],
      [
        "34字の平均",
        twoColumns([
          ["a", cells(34)],
          ["b", cells(34)],
        ]),
        [],
      ],
      [
        "平均が35字になる長短の行",
        twoColumns([
          ["a", cells(30)],
          ["b", cells(40)],
        ]),
        ["sentence-table"],
      ],
      ["長いセルがあっても1行の表", twoColumns([["a", cells(80)]]), []],
      [
        "状態のセルは text を数える",
        twoColumns([
          ["a", { status: "ok", text: cells(35) }],
          ["b", { status: "ng", text: cells(35) }],
        ]),
        ["sentence-table"],
      ],
      [
        "変わったセルは from と to を足して数える",
        twoColumns([
          ["a", { from: cells(20), to: cells(15) }],
          ["b", { from: cells(20), to: cells(15) }],
        ]),
        ["sentence-table"],
      ],
      [
        "変わったセルの from と to の足し合わせが34字",
        twoColumns([
          ["a", { from: cells(20), to: cells(14) }],
          ["b", { from: cells(20), to: cells(14) }],
        ]),
        [],
      ],
      [
        "1列だけ長ければ、ほかの列が短くても違反",
        tableWith(
          ["A", "B", "C"],
          [
            ["a", "b", cells(36)],
            ["c", "d", cells(36)],
          ],
        ),
        ["sentence-table"],
      ],
      [
        "全部の列の合計が長くても、列ごとの平均が35字未満なら通る",
        tableWith(
          ["A", "B", "C"],
          [
            [cells(20), cells(20), cells(20)],
            [cells(20), cells(20), cells(20)],
          ],
        ),
        [],
      ],
      [
        "インラインコードのパスの列は数えない",
        tableWith(
          ["ファイル", "変更"],
          [
            ["`src/server/report/core/rules/report-violation.ts`", "架空"],
            ["`src/server/report/core/report-outline-fault.ts`", "架空"],
          ],
        ),
        [],
      ],
      [
        "リンクの URL は数えない",
        twoColumns([
          ["a", `[架空](https://example.invalid/${"a".repeat(40)})`],
          ["b", `[架空](https://example.invalid/${"b".repeat(40)})`],
        ]),
        [],
      ],
      [
        "リンクの文字は数える",
        twoColumns([
          ["a", `[${cells(35)}](https://example.invalid/a)`],
          ["b", `[${cells(35)}](https://example.invalid/b)`],
        ]),
        ["sentence-table"],
      ],
      [
        "インラインコードの外の文字が35字以上なら違反",
        twoColumns([
          ["a", `${cells(35)} \`src/a.ts\``],
          ["b", `${cells(35)} \`src/b.ts\``],
        ]),
        ["sentence-table"],
      ],
      [
        "行が columns より短い表は、足りないセルを0字として行数で割る",
        twoColumns([["a", cells(40)], ["b"]]),
        ["ragged-table"],
      ],
    ] as const)("%s", (_name, table, expected) => {
      expect(kinds(draft([table]))).toEqual(expected)
    })

    it("差し戻しは表の数と字数の基準を文面に持つ", () => {
      const violations = reportViolations(
        draft([
          twoColumns([
            ["a", cells(36)],
            ["b", cells(36)],
          ]),
          twoColumns([
            ["a", cells(50)],
            ["b", cells(50)],
          ]),
        ]),
      )
      expect(violations).toEqual([{ kind: "sentence-table", count: 2 }])
      expect(reportRejectionText(violations)).toContain("セルの平均が35字以上の列がある表が2個")
    })

    it("long-table の次に並ぶ", () => {
      const long = tableWith(
        ["A", "B"],
        Array.from({ length: 11 }, () => ["a", cells(40)]),
      )
      expect(kinds(draft([long]))).toEqual(["long-table", "sentence-table"])
    })
  })

  describe("件数の上限", () => {
    const tableOf = (rowCount: number, rest = ""): LeafComponent => ({
      kind: "table",
      title: "架空の表",
      columns: ["列A", "列B"],
      rows: Array.from({ length: rowCount }, () => ["a", "1"]),
      rest,
      legend: [],
      fold: "",
      aside: "",
    })
    const listOf = (itemCount: number): LeafComponent => ({
      kind: "list",
      style: "bullet",
      items: Array.from({ length: itemCount }, () => ({
        label: "",
        text: "架空",
        done: false,
        source: "",
        branch: "",
        branchTone: "warn",
      })),
      fold: "",
      aside: "",
    })

    it.each([
      [10, "", []],
      [11, "", ["long-table"]],
      [11, "ほか 3 件", []],
    ] as const)("表が%i行で rest が「%s」なら %j", (rowCount, rest, expected) => {
      expect(kinds(draft([tableOf(rowCount, rest)]))).toEqual(expected)
    })

    it.each([
      [10, []],
      [11, ["long-list"]],
    ] as const)("list が%i件なら %j", (itemCount, expected) => {
      expect(kinds(draft([listOf(itemCount)]))).toEqual(expected)
    })
  })

  describe("chart の series の値の数は labels と揃える", () => {
    const chartOf = (
      chartKind: "bar" | "share" | "arrow" | "slope" | "span" | "funnel",
      seriesValues: readonly (readonly number[])[],
    ): LeafComponent => ({
      kind: "chart",
      title: "",
      chartKind,
      labels: ["架空A", "架空B"],
      series: seriesValues.map((values, index) => ({ name: `架空系列${String(index)}`, values })),
      horizontal: false,
      emphasis: [],
      fold: "",
      aside: "",
    })
    const pair = [1, 2]

    it.each([
      ["values の数が labels と揃わない系列", "bar", [[1]], ["ragged-chart"]],
      ["values の数が labels と揃う系列", "bar", [pair], []],
      ["share の series が1つ", "share", [pair], []],
      ["share の series が3つ", "share", [pair, pair, pair], []],
      ["arrow の series が1つ", "arrow", [pair], ["ragged-chart"]],
      ["arrow の series が3つ", "arrow", [pair, pair, pair], ["ragged-chart"]],
      ["arrow の series が2つ", "arrow", [pair, pair], []],
      ["slope の series が1つ", "slope", [pair], ["ragged-chart"]],
      ["slope の series が3つ", "slope", [pair, pair, pair], ["ragged-chart"]],
      ["slope の series が2つ", "slope", [pair, pair], []],
      ["span の series が1つ", "span", [pair], ["ragged-chart"]],
      ["span の series が3つ", "span", [pair, pair, pair], ["ragged-chart"]],
      ["span の series が2つ", "span", [pair, pair], []],
      ["funnel の後の段が前の段より少ない", "funnel", [[2, 1]], []],
      ["funnel の後の段が前の段と同じ", "funnel", [[2, 2]], []],
      ["funnel の後の段が前の段より多い", "funnel", [[1, 2]], ["ragged-chart"]],
      [
        "funnel の series が2つ",
        "funnel",
        [
          [2, 1],
          [2, 1],
        ],
        ["ragged-chart"],
      ],
    ] as const)("%s", (_, chartKind, seriesValues, expected) => {
      expect(kinds(draft([chartOf(chartKind, seriesValues)]))).toEqual(expected)
    })

    it("share は8行まで通し、9行は上限を示して差し戻す", () => {
      const shareOf = (rows: number) =>
        chartOf(
          "share",
          Array.from({ length: rows }, () => pair),
        )
      expect(kinds(draft([shareOf(8)]))).toEqual([])
      const violations = reportViolations(draft([shareOf(9)]))
      expect(violations).toEqual([{ kind: "ragged-chart", count: 1 }])
      expect(reportRejectionText(violations)).toContain("`share` は8行までにする")
    })
  })

  describe("chartGrid は図の数・値の数・系列の名前を揃える", () => {
    type Panel = {
      readonly heading: string
      readonly series: readonly { name: string; values: readonly number[] }[]
    }
    const panel = (
      heading: string,
      values: readonly number[] = [1, 2],
      name = "架空系列",
    ): Panel => ({
      heading,
      series: [{ name, values }],
    })
    const gridOf = (panels: readonly Panel[]): LeafComponent => ({
      kind: "chartGrid",
      title: "",
      chartKind: "bar",
      labels: ["架空A", "架空B"],
      panels,
      fold: "",
      aside: "",
    })

    it("図が2〜6個で値の数と系列の名前が揃えば違反にしない", () => {
      expect(kinds(draft([gridOf([panel("甲"), panel("乙")])]))).toEqual([])
      expect(kinds(draft([gridOf(Array.from({ length: 6 }, (_, i) => panel(String(i))))]))).toEqual(
        [],
      )
    })

    it.each([
      ["図が1つ", [panel("甲")]],
      ["図が7つ", Array.from({ length: 7 }, (_, i) => panel(String(i)))],
      ["values の数が labels と違う", [panel("甲"), panel("乙", [1])]],
      ["系列の名前の組が違う", [panel("甲"), panel("乙", [1, 2], "別の系列")]],
    ])("%s なら chart-grid-shape で差し戻し、文面に上限を載せる", (_, panels) => {
      const violations = reportViolations(draft([gridOf(panels)]))
      expect(violations).toEqual([{ kind: "chart-grid-shape", count: 1 }])
      expect(reportRejectionText(violations)).toContain("図を2〜6個にし")
    })
  })

  describe("chart の tones は share と系列が1つの bar だけに labels と同じ数で、emphasis と併せない", () => {
    type Tone = "ok" | "warn" | "ng" | "info" | "none"
    const chartOf = (
      chartKind: "share" | "bar",
      tones: readonly Tone[],
      emphasis: readonly string[] = [],
      seriesCount = 1,
    ): LeafComponent => ({
      kind: "chart",
      title: "",
      chartKind,
      labels: ["架空A", "架空B"],
      series: Array.from({ length: seriesCount }, (_, index) => ({
        name: `架空系列${index}`,
        values: [1, 2],
      })),
      horizontal: false,
      emphasis,
      tones,
      fold: "",
      aside: "",
    })

    it.each([
      ["系列が2つの bar の tones", chartOf("bar", ["ok", "none"], [], 2)],
      ["labels より短い bar の tones", chartOf("bar", ["ok"])],
      ["labels より短い tones", chartOf("share", ["ok"])],
      ["labels より長い tones", chartOf("share", ["ok", "warn", "info"])],
      ["emphasis と併せた tones", chartOf("share", ["ok", "none"], ["架空A"])],
    ])("%s は違反", (_, chart) => {
      const violations = reportViolations(draft([chart]))
      expect(violations).toEqual([{ kind: "chart-tone-range", count: 1 }])
      expect(reportRejectionText(violations)).toContain("系列が1つの `bar`")
    })

    it("系列が1つの bar で labels と同じ数なら違反にしない", () => {
      expect(kinds(draft([chartOf("bar", ["ng", "ok"])]))).toEqual([])
    })

    it("share で labels と同じ数なら違反にしない", () => {
      expect(kinds(draft([chartOf("share", ["info", "ok"])]))).toEqual([])
    })
  })

  describe("stats の series は3つ以上", () => {
    const EMPTY = {
      before: "",
      total: "",
      better: "",
      target: "",
      targetGap: "",
      change: "",
    } as const
    const statsOf = (series: readonly number[]): LeafComponent => ({
      kind: "stats",
      items: [
        { ...EMPTY, value: "1", label: "架空A", series },
        { ...EMPTY, value: "2", label: "架空B", series: [] },
        { ...EMPTY, value: "3", label: "架空C", series: [] },
      ],
      fold: "",
      aside: "",
    })

    it.each([
      [0, []],
      [1, ["short-series"]],
      [2, ["short-series"]],
      [3, []],
    ] as const)("series が%i個なら %j", (count, expected) => {
      const series = Array.from({ length: count }, (_, index) => index)
      expect(kinds(draft([statsOf(series)]))).toEqual(expected)
    })
  })
})
