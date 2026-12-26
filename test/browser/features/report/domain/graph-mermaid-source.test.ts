import { describe, expect, it } from "vitest"

import {
  graphLegendItemsOf,
  graphSource,
} from "../../../../../src/browser/features/report/domain/graph-mermaid-source.ts"
import type { ReportGraph } from "../../../../../src/shared/report/report-block-diagram.ts"

const graphOf = (source: string, legend: ReportGraph["legend"] = []): ReportGraph => ({
  direction: "LR",
  legend,
  source,
})

const sourceOf = (source: string, legend: ReportGraph["legend"] = []): string =>
  graphSource(graphOf(source, legend))

/** 凡例の項目を「見本の種類, 字」の組にする。 */
const legendOf = (source: string, legend: ReportGraph["legend"] = []): readonly string[][] =>
  graphLegendItemsOf(graphOf(source, legend)).map((item) => {
    switch (item.kind) {
      case "shape":
        return [`shape-${item.shape}`, item.label]
      case "change":
        return [item.change, item.label]
      case "return":
        return ["return", item.label]
      case "tone":
        return [`tone-${item.tone}`, item.label]
    }
  })

const CHANGE_LEGEND = [
  ["added", "足した"],
  ["removed", "消した"],
  ["changed", "変えた"],
]

describe("graph の部品の mermaid のソースと凡例", () => {
  it("graph は ID を n0 から振り直し、ラベルを引用符で包んだ flowchart にする", () => {
    const source = '@a (b) "c" `d` -> (架空の丸)\n架空の丸 -> {架空の分岐}: a|b'

    expect(sourceOf(source)).toBe(
      [
        "flowchart LR",
        '  n0["@a (b) #quot;c#quot; #96;d#96;"]',
        '  n1(["架空の丸"])',
        '  n2{"架空の分岐"}',
        "  n0 --> n1",
        '  n1 -->|"a|b"| n2',
      ].join("\n"),
    )
    expect(legendOf(source)).toEqual([
      ["shape-round", "入口・出口"],
      ["shape-box", "処理"],
      ["shape-decision", "分岐"],
    ])
  })

  it("graph のノードの説明はラベルの2行目に小さい字で置き、HTML に読まれる記号は実体にする", () => {
    expect(sourceOf("甲 | 説明 <b> & 続き\n甲 -> 乙\n甲 -> 丙")).toBe(
      [
        "flowchart LR",
        '  n0["甲<br/><sub>説明 #lt;b#gt; #amp; 続き</sub>"]',
        '  n1["乙"]',
        '  n2["丙"]',
        "  n0 --> n1",
        "  n0 --> n2",
      ].join("\n"),
    )
    expect(sourceOf("甲 | 一行目\\n二行目&\\n三行目")).toContain(
      'n0["甲<br/><sub>一行目<br/>二行目#amp;<br/>三行目</sub>"]',
    )
  })

  it("graph の名前・群・辺のラベルの HTML は字として逃がし、mermaid に要素として読ませない", () => {
    // 名前は `:` を持てないので、名前と群には scheme の無い URL を書く
    const nameTag = "<img src='//example.invalid/a.png'>"
    const labelTag = "<img src='https://example.invalid/b.png'>"
    const source = sourceOf(`[${nameTag}]\n${nameTag} -> 乙: ${labelTag} & c\n[]`)

    expect(source).toContain(`subgraph g0["#lt;img src='//example.invalid/a.png'#gt;"]`)
    expect(source).toContain(`n0["#lt;img src='//example.invalid/a.png'#gt;"]`)
    expect(source).toContain(`n0 -->|"#lt;img src='https://example.invalid/b.png'#gt; #amp; c"| n1`)
    expect(source).not.toContain("<img")
  })

  it("graph の囲みを subgraph にして、群の外のノードを先に宣言し、群ごとに地の色の style を足す", () => {
    expect(sourceOf("A -> B\n[架空の群]\nB -> C\n[]\nD")).toBe(
      [
        "flowchart LR",
        '  n0["A"]',
        '  n3["D"]',
        '  subgraph g0["架空の群"]',
        '    n1["B"]',
        '    n2["C"]',
        "  end",
        "  n0 --> n1",
        "  n1 --> n2",
        "  style g0 fill:var(--graph-ground-1),stroke:var(--rule-quiet),stroke-width:1px",
      ].join("\n"),
    )
  })

  it("入れ子の囲みは外側の subgraph の中に内側の subgraph を出し、直のノードは内側のあとに置く", () => {
    expect(sourceOf("[外]\n[内]\nA\n[]\nB\n[]\nA -> B")).toContain(
      [
        '  subgraph g1["外"]',
        '    subgraph g0["内"]',
        '      n0["A"]',
        "    end",
        '    n1["B"]',
        "  end",
      ].join("\n"),
    )
  })

  it("色の目印の無い群に地の色を順に当て、3つで巡る。目印のある群は数えない", () => {
    const source = sourceOf("[甲]\nA\n[]\n[乙] @a\nB\n[]\n[丙]\nC\n[]\n[丁]\nD\n[]\n[戊]\nE\n[]")

    expect(
      [...source.matchAll(/style g(\d) fill:var\(--graph-ground-(\d)\)/g)].map(
        ([, group, ground]) => [group, ground],
      ),
    ).toEqual([
      ["0", "1"],
      ["2", "2"],
      ["3", "3"],
      ["4", "1"],
    ])
  })

  it("graph の戻り道を戻り道の色の破線にし、凡例に「戻り道」を足す。変更の印は戻り道より先に効く", () => {
    const source = "A -> B\nA <- B: 呼び直す\n+ B <- C"

    expect(sourceOf(source)).toBe(
      [
        "flowchart LR",
        '  n0["A"]',
        '  n1["B"]',
        '  n2["C"]',
        "  n0 --> n1",
        '  n1 -->|"呼び直す"| n0',
        "  n2 --> n1",
        "  classDef added stroke:var(--state-ok),stroke-width:3px",
        "  linkStyle 1 stroke:var(--graph-return),stroke-width:1.25px,stroke-dasharray:10 4 2 4",
        "  linkStyle 2 stroke:var(--state-ok),stroke-width:2px,stroke-dasharray:10 4 2 4",
      ].join("\n"),
    )
    expect(legendOf(source)).toEqual([
      ["added", "足した"],
      ["return", "戻り道"],
    ])
    expect(legendOf("A -> B\nA -> C")).toEqual([])
  })

  it.each([
    ["ノードの印", "~ A\nA -> B", ["changed"]],
    ["エッジの印", "- A -> B", ["removed"]],
    ["足したと変えた", "+ A -> B\n~ C\nB -> C", ["added", "changed"]],
  ])("graph の印の凡例は図で使った印だけ出す（%s）", (_, source, changes) => {
    expect(legendOf(source).map(([kind]) => kind)).toEqual(changes)
  })

  it.each([
    ["箱だけ", "A -> B\nA -> C", []],
    ["箱と角丸", "(A) -> B\nB -> C\nB -> D", ["shape-round", "shape-box"]],
    ["群があっても形が1種", "[群]\nA -> B\n[]", []],
    ["3種", "(A) -> B\nB -> {C}", ["shape-round", "shape-box", "shape-decision"]],
  ])(
    "graph の形の凡例は形が2種以上のときだけ、出た形を出す順で並べる（%s）",
    (_, source, shapes) => {
      expect(legendOf(source).map(([kind]) => kind)).toEqual(shapes)
    },
  )

  it("graph の形の凡例は印の凡例と同じ並びに、形を先に並べる", () => {
    expect(legendOf("(A) -> B\n+ B -> C\nB -> D").map(([kind]) => kind)).toEqual([
      "shape-round",
      "shape-box",
      "added",
    ])
  })

  it("graph の印を classDef / class / linkStyle にし、凡例は印のある図にだけ付ける", () => {
    const marked = "+ A -> B\n- B -> C: 語\n~ D\n- E\nB -> D"

    expect(sourceOf(marked)).toBe(
      [
        "flowchart LR",
        '  n0["A"]',
        '  n1["B"]',
        '  n2["C"]',
        '  n3["D"]',
        '  n4["E"]',
        "  n0 --> n1",
        '  n1 -->|"語"| n2',
        "  n1 --> n3",
        "  classDef added stroke:var(--state-ok),stroke-width:3px",
        "  classDef removed stroke:var(--state-ng),stroke-width:3px,stroke-dasharray:5 4",
        "  classDef changed stroke:var(--state-warn),stroke-width:3px",
        "  class n3 changed",
        "  class n4 removed",
        "  linkStyle 0 stroke:var(--state-ok),stroke-width:2px",
        "  linkStyle 1 stroke:var(--state-ng),stroke-width:2px,stroke-dasharray:10 5",
      ].join("\n"),
    )
    expect(legendOf(marked)).toEqual(CHANGE_LEGEND)
    expect(sourceOf("A -> B\nA -> C")).toBe(
      ["flowchart LR", '  n0["A"]', '  n1["B"]', '  n2["C"]', "  n0 --> n1", "  n0 --> n2"].join(
        "\n",
      ),
    )
  })

  it("graph の色の目印を系列色の classDef（地は薄い塗り）/ style / linkStyle にし、点線のエッジを破線にして、凡例に色の目印を並べる", () => {
    const source = "[層] @a\nA @b\nB -.> C @c\n[]\nD -> E: 語 @b\nE -.> D\n+ F @a\nF -> A"
    const legend: ReportGraph["legend"] = [
      { tone: "a", label: "甲" },
      { tone: "b", label: "乙" },
    ]

    expect(sourceOf(source, legend)).toBe(
      [
        "flowchart LR",
        '  n3["D"]',
        '  n4["E"]',
        '  n5["F"]',
        '  subgraph g0["層"]',
        '    n0["A"]',
        '    n1["B"]',
        '    n2["C"]',
        "  end",
        "  n1 --> n2",
        '  n3 -->|"語"| n4',
        "  n4 --> n3",
        "  n5 --> n0",
        "  style g0 fill:var(--surface),stroke:var(--chart-series-1),stroke-width:1px",
        "  classDef added stroke:var(--state-ok),stroke-width:3px",
        "  classDef tone-b fill:var(--graph-tone-fill-b),stroke:var(--chart-series-2),stroke-width:1.5px",
        "  class n0 tone-b",
        "  class n5 added",
        "  linkStyle 0 stroke:var(--chart-series-3),stroke-width:1.25px,stroke-dasharray:2 4",
        "  linkStyle 1 stroke:var(--chart-series-2),stroke-width:1.25px",
        "  linkStyle 2 stroke-dasharray:2 4",
      ].join("\n"),
    )
    expect(legendOf(source, legend)).toEqual([
      ["added", "足した"],
      ["tone-a", "甲"],
      ["tone-b", "乙"],
    ])
  })
})
