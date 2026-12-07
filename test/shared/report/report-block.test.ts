import { omit } from "remeda"
import { describe, expect, it } from "vitest"

import { parseReportFigure } from "../../../src/shared/report/a2ui-report-catalog.ts"
import {
  figureBlockSchema,
  namedWriterBlockSchema,
  parseLeafComponents,
  type LeafComponent,
} from "../../../src/shared/report/report-block.ts"

const text = (value: string): LeafComponent => ({ kind: "text", text: value, fold: "", aside: "" })

const firstOf = (block: unknown): unknown => parseLeafComponents([block])[0]

describe("stats の個数の説明", () => {
  const item = { before: "", value: "1", label: "架空" }
  const statsWith = (count: number): unknown =>
    firstOf({ kind: "stats", items: Array.from({ length: count }, () => item), fold: "" })

  it("2つの stats は受け付けず、3つと4つは受け付ける", () => {
    expect(statsWith(2)).toBeUndefined()
    expect(statsWith(3)).toMatchObject({ kind: "stats" })
    expect(statsWith(4)).toMatchObject({ kind: "stats" })
    expect(statsWith(5)).toBeUndefined()
  })
})

describe("parseLeafComponents", () => {
  it("配列でない値は空", () => {
    expect(parseLeafComponents(undefined)).toEqual([])
    expect(parseLeafComponents({ kind: "text" })).toEqual([])
  })

  it("崩れた塊と知らない種類の塊は落とし、残りを順に返す", () => {
    expect(
      parseLeafComponents([{ kind: "架空の種類" }, text("架空の一。"), { kind: "text" }]),
    ).toEqual([text("架空の一。")])
  })

  it("stats の total・series・better と table の rest は、省くと空になり、渡せば残る", () => {
    const item = { before: "", value: "1", label: "架空" }
    const parse = (extra: object): unknown =>
      firstOf({ kind: "stats", items: [{ ...item, ...extra }, item, item], fold: "", aside: "" })
    const empty = { total: "", series: [], better: "" }
    const given = { total: "5", series: [1, 2, 3], better: "down" }
    const table = (extra: object): unknown =>
      firstOf({ kind: "table", title: "", columns: ["a", "b"], rows: [["1", "2"]], ...extra })

    expect(parse({})).toMatchObject({ items: [empty, empty, empty] })
    expect(parse(given)).toMatchObject({ items: [given, empty, empty] })
    expect(table({})).toMatchObject({ rest: "" })
    expect(table({ rest: "ほか 3 件" })).toMatchObject({ rest: "ほか 3 件" })
  })

  it("code の marks は省くと空になり、形の違う印は塊ごと受けない", () => {
    const code = { kind: "code", language: "ts", source: "架空" }

    expect(firstOf(code)).toMatchObject({ marks: [], path: "" })
    expect(firstOf({ ...code, marks: [{ lines: "1", label: "架空" }] })).toMatchObject({
      marks: [{ lines: "1", label: "架空" }],
    })
    expect(firstOf({ ...code, marks: [{ lines: 1, label: "架空" }] })).toBeUndefined()
  })

  it("どの種類の塊も aside は省くと空文字になり、渡せば残る", () => {
    const blocks = parseLeafComponents([
      { kind: "text", text: "架空の本文。" },
      { kind: "note", tone: "memo", text: "架空の覚え書き。", aside: "架空の出典" },
      {
        kind: "table",
        title: "",
        columns: ["a", "b"],
        rows: [["1", "2"]],
        aside: "架空の表の出典",
      },
    ])

    expect(blocks.map((block) => block.aside)).toEqual(["", "架空の出典", "架空の表の出典"])
  })

  it("前後の compare は側が画像・コード・箇条のどれかで、左右で種類が違っても受ける", () => {
    const compareFigure = {
      kind: "compare",
      title: "架空の前後",
      relation: "before-after",
      sides: [
        { heading: "", kind: "points", points: ["架空の1行"] },
        { heading: "", kind: "image", path: "架空/after.png" },
      ],
      fold: "",
      aside: "",
    }
    const [first, second] = compareFigure.sides

    expect(firstOf(compareFigure)).toEqual(compareFigure)
    expect(
      firstOf({
        ...compareFigure,
        sides: [{ heading: "", kind: "code", language: "ts", source: "架空" }, second],
      }),
    ).toMatchObject({ sides: [{ kind: "code" }, { kind: "image" }] })
    const region = { left: 10, top: 20, width: 30, height: 40 }
    const withRegion = {
      ...compareFigure,
      sides: [first, { heading: "", kind: "image", path: "架空/after.png", region }],
    }
    expect(firstOf(withRegion)).toMatchObject({ sides: [{}, { region }] })
    for (const broken of [
      {
        ...compareFigure,
        sides: [first, { heading: "", kind: "image", path: "架空/after.png", region: { left: 1 } }],
      },
      { ...compareFigure, sides: [first] },
      { ...compareFigure, sides: [{ heading: "", kind: "points", points: [] }, second] },
      { ...compareFigure, sides: [{ heading: "", kind: "text", text: "架空" }, second] },
    ]) {
      expect(firstOf(broken)).toBeUndefined()
    }
  })

  it("前後の compare の側に mermaid を置け、graph の側は受けない", () => {
    const graph = {
      heading: "",
      kind: "graph",
      direction: "LR",
      source: "(架空の始点) -> 架空の処理",
    }
    const compareFigure = (before: object, after: object) => ({
      kind: "compare",
      title: "",
      relation: "before-after",
      sides: [before, after],
      fold: "",
      aside: "",
    })
    const mermaid = { heading: "", kind: "mermaid", source: "sequenceDiagram\n  A->>B: 架空" }

    expect(firstOf(compareFigure(mermaid, mermaid))).toMatchObject({ sides: [mermaid, mermaid] })
    expect(firstOf(compareFigure(graph, mermaid))).toBeUndefined()
  })

  it("compare の塊は側がちょうど2つで箇条があるときだけ受け、kind の無い旧い側は対等な2つの箇条として読む", () => {
    const side = { heading: "案A", points: ["架空の1行"] }
    const compare = { kind: "compare", title: "", sides: [side, side], fold: "", aside: "" }

    expect(firstOf(compare)).toEqual({
      ...compare,
      relation: "versus",
      sides: [
        { kind: "points", ...side },
        { kind: "points", ...side },
      ],
    })
    for (const broken of [
      { ...compare, sides: [side] },
      { ...compare, sides: [side, side, side] },
      { ...compare, sides: [side, { heading: "案B", points: [] }] },
    ]) {
      expect(firstOf(broken)).toBeUndefined()
    }
  })

  it("matrix の塊を受け、状態の外の値の行を持つ塊は落とす", () => {
    const matrix = {
      kind: "matrix",
      title: "架空の対応",
      columns: ["列A", "列B"],
      rows: [{ name: "行1", cells: ["ok", "na"] }],
      fold: "",
      aside: "",
    }
    const broken = { ...matrix, rows: [{ name: "行1", cells: ["ok", "good"] }] }

    expect(firstOf(matrix)).toEqual(matrix)
    expect(firstOf(broken)).toBeUndefined()
  })

  it("matrix はセルの補足・採った列・末尾の値の行を受け、13字の補足は落とす", () => {
    const matrix = {
      kind: "matrix",
      title: "架空の対応",
      columns: ["列A", "列B"],
      rows: [{ name: "行1", cells: ["ok", { status: "warn", note: "あ".repeat(12) }] }],
      emphasisColumn: 1,
      footer: [{ name: "月額", cells: ["0円", "500円"] }],
      fold: "",
      aside: "",
    }
    const longNote = {
      ...matrix,
      rows: [{ name: "行1", cells: ["ok", { status: "warn", note: "あ".repeat(13) }] }],
    }

    expect(firstOf(matrix)).toEqual(matrix)
    expect(firstOf(longNote)).toBeUndefined()
  })

  it("image の塊を受けて省いた notes を空の並びで、fold を空文字で補い、path か caption の無い塊は落とす", () => {
    const image = { kind: "image", path: "架空/after.png", caption: "架空の画面" }
    const annotated = { ...image, notes: ["左上の架空の帯"] }

    expect(parseLeafComponents([image, annotated])).toEqual([
      { ...image, notes: [], fold: "", aside: "" },
      { ...annotated, fold: "", aside: "" },
    ])
    expect(
      parseLeafComponents([
        { kind: "image", caption: "架空" },
        { kind: "image", path: "架空.png" },
      ]),
    ).toEqual([])
  })

  describe("shots の塊", () => {
    const scene = (label: string, width: number) => ({
      path: `架空/${label}.png`,
      label,
      width,
      status: "ok",
    })
    const shots = (items: readonly unknown[]): unknown => ({
      kind: "shots",
      title: "架空の場面",
      items,
    })
    const withoutWidth = omit(scene("幅なし", 1400), ["width"])
    const withoutStatus = omit(scene("結果なし", 1400), ["status"])

    it("2〜8 件の場面を受け、省いた fold・aside を空文字で補う", () => {
      const pair = [scene("広い幅", 1400), scene("狭い幅", 390)]
      const eight = Array.from({ length: 8 }, (_, index) => scene(`場面${String(index)}`, 1400))

      expect(parseLeafComponents([shots(pair), shots(eight)])).toEqual([
        { kind: "shots", title: "架空の場面", items: pair, fold: "", aside: "" },
        { kind: "shots", title: "架空の場面", items: eight, fold: "", aside: "" },
      ])
    })

    it.each([
      ["場面が 1 件", [scene("広い幅", 1400)]],
      ["場面が 9 件", Array.from({ length: 9 }, () => scene("広い幅", 1400))],
      ["幅の欠けた場面", [scene("広い幅", 1400), withoutWidth]],
      ["結果の欠けた場面", [scene("広い幅", 1400), withoutStatus]],
      ["空白だけの名前", [scene("広い幅", 1400), scene("  ", 390)]],
      ["幅が 0", [scene("広い幅", 1400), scene("狭い幅", 0)]],
      ["3 値の外の結果", [scene("広い幅", 1400), { ...scene("狭い幅", 390), status: "info" }]],
    ])("%s の塊は落とす", (_, items) => {
      expect(parseLeafComponents([shots(items)])).toEqual([])
    })
  })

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

    it("3 件と 60 件の値を受け、目標を省いた形も通す", () => {
      const target = { value: 1, label: "目標" }

      expect(
        parseLeafComponents([
          samples({ values: valuesOf(3), target }),
          samples({ values: valuesOf(60) }),
        ]),
      ).toEqual([
        {
          kind: "samples",
          title: "架空の計測",
          values: valuesOf(3),
          unit: "秒",
          label: "架空の待ち時間",
          target,
          fold: "",
          aside: "",
        },
        {
          kind: "samples",
          title: "架空の計測",
          values: valuesOf(60),
          unit: "秒",
          label: "架空の待ち時間",
          fold: "",
          aside: "",
        },
      ])
    })

    it.each([
      ["値が 2 件", samples({ values: valuesOf(2) })],
      ["値が 61 件", samples({ values: valuesOf(61) })],
      ["単位の欠けた形", omit(base, ["unit"])],
      ["軸の名前の欠けた形", omit(base, ["label"])],
      ["空白だけの単位", samples({ unit: "  " })],
      ["空白だけの目標の線の名前", samples({ target: { value: 1, label: " " } })],
    ])("%s の塊は落とす", (_, block) => {
      expect(parseLeafComponents([block])).toEqual([])
    })
  })

  it("mermaid と chart の塊は省いた title を空文字で補う", () => {
    const mermaid = { kind: "mermaid", source: "sequenceDiagram\n  A ->> B: x" }
    const chart = {
      kind: "chart",
      chartKind: "bar",
      labels: ["架空の一"],
      series: [{ name: "架空の系列", values: [1] }],
    }

    expect(parseLeafComponents([mermaid, chart])).toEqual([
      { ...mermaid, title: "", fold: "", aside: "" },
      { ...chart, title: "", horizontal: false, emphasis: [], fold: "", aside: "" },
    ])
  })

  it("chart の chartKind は arrow・slope・span・share を受け、未知の種類は受けない", () => {
    const chart = {
      kind: "chart",
      labels: ["架空の一"],
      series: [
        { name: "架空の前", values: [1] },
        { name: "架空の後", values: [2] },
      ],
    }
    const parsed = (chartKind: string) => parseLeafComponents([{ ...chart, chartKind }]).length

    expect(["arrow", "slope", "span", "share", "radar"].map(parsed)).toEqual([1, 1, 1, 1, 0])
  })

  it("chart の tones は5つの色の語を受け、省けば欄が無く、ほかの語は受けない", () => {
    const share = {
      kind: "chart",
      chartKind: "share",
      labels: ["架空の一", "架空の二"],
      series: [{ name: "架空の件数", values: [1, 2] }],
    }
    const withTones = (tones: readonly string[]) => firstOf({ ...share, tones })

    expect(withTones(["ok", "none"])).toMatchObject({ tones: ["ok", "none"] })
    expect(withTones(["warn", "ng"])).toMatchObject({ tones: ["warn", "ng"] })
    expect(withTones(["info", "info"])).toMatchObject({ tones: ["info", "info"] })
    expect(firstOf(share)).not.toHaveProperty("tones")
    expect(withTones(["ok", "error"])).toBeUndefined()
  })

  describe("svg の塊", () => {
    const rect = { kind: "rect", x: 10, y: 10, width: 100, height: 40 }
    const line = { kind: "line", x1: 0, y1: 0, x2: 50, y2: 50 }
    const textShape = { kind: "text", x: 5, y: 5, text: "架空の字" }
    const svg = { kind: "svg", width: 200, height: 100, shapes: [rect, line, textShape] }

    it("rect・line・text の3種を読み、省いた label・emphasis・arrow・title・fold を補う", () => {
      expect(parseLeafComponents([svg])).toEqual([
        {
          ...svg,
          title: "",
          fold: "",
          aside: "",
          legend: [],
          shapes: [
            { ...rect, label: "", sub: "", emphasis: false, labelAt: "center", tone: "none" },
            { ...line, arrow: false, label: "", dashed: false, tone: "none" },
            { ...textShape, anchor: "start" },
          ],
        },
      ])
    })

    it("前後の compare の側に置ける", () => {
      const side = { heading: "", kind: "svg", width: 200, height: 100, shapes: [textShape] }

      expect(
        parseLeafComponents([
          { kind: "compare", title: "t", relation: "before-after", sides: [side, side] },
        ]),
      ).toHaveLength(1)
    })

    it("図形が無い・大きさが正でない・知らない図形の塊は落とす", () => {
      const broken = [
        { ...svg, shapes: [] },
        { ...svg, width: 0 },
        { ...svg, shapes: [{ kind: "circle", x: 1, y: 1 }] },
        { ...svg, shapes: [{ ...rect, width: -1 }] },
      ]

      expect(parseLeafComponents(broken)).toEqual([])
    })
  })

  describe("graph の塊", () => {
    const graph = {
      kind: "graph",
      direction: "TD",
      source: "(架空の始点) -> 架空の処理",
    }
    const blocksOf = (block: unknown) => parseLeafComponents([block])

    it("通り、title・fold は空文字で、legend は空の並びで補う", () => {
      expect(blocksOf(graph)).toEqual([{ ...graph, title: "", fold: "", aside: "", legend: [] }])
      expect(figureBlockSchema.safeParse(graph).success).toBe(true)
    })

    it("legend の色の名前の並びを受け、a〜e の外の色は落ちる", () => {
      const legend = [{ tone: "a", label: "架空の層" }]

      expect(blocksOf({ ...graph, legend })).toEqual([
        { ...graph, title: "", fold: "", aside: "", legend },
      ])
      expect(
        figureBlockSchema.safeParse({ ...graph, legend: [{ tone: "f", label: "架空" }] }).success,
      ).toBe(false)
    })

    it("nodes・edges の旧い形と、ノードが1つも無い source は落ちる", () => {
      const broken = [
        {
          kind: "graph",
          direction: "TD",
          nodes: [{ id: "a", label: "架空", shape: "box" }],
          edges: [],
        },
        { ...graph, source: "" },
        { ...graph, source: "\n  \n" },
      ]
      for (const block of broken) {
        expect(blocksOf(block)).toEqual([])
        expect(figureBlockSchema.safeParse(block).success).toBe(false)
      }
    })
  })

  describe("claims の塊", () => {
    const claimsWith = (item: object) => ({ kind: "claims", items: [item] })
    const blocksOf = (block: unknown) => parseLeafComponents([block])

    it("問い・出どころの無い記録済みの形も、省いた欄を空文字で補って受ける", () => {
      expect(blocksOf(claimsWith({ claim: "架空の主張", certainty: "confirmed" }))).toEqual([
        {
          kind: "claims",
          items: [
            {
              claim: "架空の主張",
              certainty: "confirmed",
              basis: "",
              howToVerify: "",
              question: "",
              source: "",
            },
          ],
          fold: "",
          aside: "",
        },
      ])
    })

    it("問いを持つ確定の項目は出どころが無いと受けず、source を名指して差し戻す", () => {
      const finding = {
        question: "架空の設定はどこで読む?",
        claim: "架空の起動時に1回だけ読む",
        certainty: "confirmed",
      }
      const block = claimsWith(finding)

      expect(blocksOf(block)).toEqual([])
      expect(
        namedWriterBlockSchema.safeParse(block).error?.issues.map((issue) => issue.path),
      ).toEqual([["items", 0, "source"]])
      expect(blocksOf(claimsWith({ ...finding, source: "  " }))).toEqual([])
    })

    it("問いを持つ確定の項目も出どころがあれば受け、問いの無い確定の項目は出どころを省ける", () => {
      const finding = {
        question: "架空の設定はどこで読む?",
        claim: "架空の起動時に1回だけ読む",
        certainty: "confirmed",
        source: "`src/fictional/config.ts:12`",
      }

      expect(blocksOf(claimsWith(finding))).toMatchObject([
        { items: [{ question: finding.question, source: finding.source }] },
      ])
      expect(blocksOf(claimsWith({ claim: "架空の主張", certainty: "confirmed" }))).toHaveLength(1)
    })

    it("空白だけの問いは問いを持たない扱いで、確定でも出どころを省ける", () => {
      const block = claimsWith({ question: "  ", claim: "架空の主張", certainty: "confirmed" })

      expect(blocksOf(block)).toHaveLength(1)
    })

    it.each([
      ["推測で確かめ方なし", { certainty: "inferred" }],
      ["未確認で確かめ方が空白だけ", { certainty: "unverified", howToVerify: "  " }],
    ])("%s は受けず、howToVerify を名指して差し戻す", (_, extra) => {
      const block = claimsWith({ claim: "架空の主張", basis: "架空の根拠", ...extra })

      expect(blocksOf(block)).toEqual([])
      expect(
        namedWriterBlockSchema.safeParse(block).error?.issues.map((issue) => issue.path),
      ).toEqual([["items", 0, "howToVerify"]])
    })

    it("確定でない項目も確かめ方があれば受け、列挙の外の確度は受けない", () => {
      const item = { claim: "架空の主張", howToVerify: "架空の確かめ方" }

      expect(blocksOf(claimsWith({ ...item, certainty: "inferred" }))).toHaveLength(1)
      expect(blocksOf(claimsWith({ ...item, certainty: "unverified" }))).toHaveLength(1)
      expect(blocksOf(claimsWith({ ...item, certainty: "架空の確度" }))).toEqual([])
    })
  })

  describe("causeChain の塊", () => {
    const symptom = { text: "架空の一覧が空になる", evidence: "架空の記録に 0 件" }
    const link = {
      text: "架空の検査が全件を落とす",
      evidence: "架空.ts:12",
      certainty: "confirmed",
    }
    const chainWith = (links: readonly unknown[], extra: object = {}) => ({
      kind: "causeChain",
      title: "架空の原因",
      symptom,
      links,
      ...extra,
    })
    const blocksOf = (block: unknown) => parseLeafComponents([block])

    it("対処と除外した仮説を省いた形を受け、確定の段の確かめ方と並びを空で補う", () => {
      expect(blocksOf(chainWith([link]))).toEqual([
        {
          kind: "causeChain",
          title: "架空の原因",
          symptom,
          links: [{ ...link, howToVerify: "" }],
          ruledOut: [],
          fold: "",
          aside: "",
        },
      ])
    })

    it("6 段の連鎖と対処と除外した仮説を受ける", () => {
      const fix = { text: "架空の上限を直す", state: "done" }
      const ruledOut = [{ hypothesis: "架空の仮説", reason: "架空の打ち消し" }]

      expect(
        blocksOf(
          chainWith(
            Array.from({ length: 6 }, () => link),
            { fix, ruledOut },
          ),
        ),
      ).toMatchObject([{ fix: { ...fix, evidence: "" }, ruledOut }])
    })

    it.each([
      ["段が 0 件", chainWith([])],
      ["段が 7 件", chainWith(Array.from({ length: 7 }, () => link))],
      ["根拠の欠けた段", chainWith([omit(link, ["evidence"])])],
      ["確度の欠けた段", chainWith([omit(link, ["certainty"])])],
      ["根拠が空白だけの段", chainWith([{ ...link, evidence: "  " }])],
      ["症状の欠けた形", omit(chainWith([link]), ["symptom"])],
      ["対処の状態が 2 値の外", chainWith([link], { fix: { text: "架空の直し", state: "架空" } })],
    ])("%s は落とす", (_, block) => {
      expect(blocksOf(block)).toEqual([])
    })

    it("確定でない段は確かめ方が無いと受けず、howToVerify を名指して差し戻す", () => {
      const block = chainWith([link, { ...link, certainty: "inferred" }])

      expect(blocksOf(block)).toEqual([])
      expect(
        namedWriterBlockSchema.safeParse(block).error?.issues.map((issue) => issue.path),
      ).toEqual([["links", 1, "howToVerify"]])
      expect(
        blocksOf(chainWith([{ ...link, certainty: "unverified", howToVerify: "架空の手順" }])),
      ).toHaveLength(1)
    })
  })

  describe("haltPoint の塊", () => {
    const halt = {
      kind: "haltPoint",
      stoppedAt: "架空の移行の 3 番目のフェーズ",
      cause: "架空の重複したキー",
      evidence: "架空.log:12",
      kept: ["架空の定義"],
      reverted: ["架空の移行済みの行"],
      needs: "架空の重複の扱いの決定",
    }
    const blocksOf = (block: unknown) => parseLeafComponents([block])

    it("残したもの・戻したものが空の並びの形を受ける", () => {
      expect(blocksOf({ ...halt, kept: [], reverted: [] })).toEqual([
        { ...halt, kept: [], reverted: [], fold: "", aside: "" },
      ])
    })

    it.each(["stoppedAt", "cause", "evidence", "kept", "reverted", "needs"] as const)(
      "%s の欠けた形は落とす",
      (field) => {
        expect(blocksOf(omit(halt, [field]))).toEqual([])
      },
    )

    it.each([
      ["空白だけの停止位置", { stoppedAt: "  " }],
      ["空白だけの再開の条件", { needs: "  " }],
      ["空白だけの残したものの項目", { kept: ["  "] }],
    ])("%s は落とす", (_, extra) => {
      expect(blocksOf({ ...halt, ...extra })).toEqual([])
    })
  })

  it("外した種類の figure の旧い記録は unrecorded に畳む", () => {
    expect(parseReportFigure({ kind: "dimension", title: "", parts: [] })).toEqual({
      kind: "none",
      reason: "unrecorded",
    })
  })
})
