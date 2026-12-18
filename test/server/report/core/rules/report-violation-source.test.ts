import { describe, expect, it } from "vitest"

import type { ReportDraft } from "../../../../../src/server/report/core/rules/draft.ts"
import { mermaidSourcesOfLeaves } from "../../../../../src/server/report/core/rules/figure/diagram.ts"
import {
  reportRejectionText,
  reportViolations,
} from "../../../../../src/server/report/core/rules/report-violation.ts"
import { REPORT_MERMAID_KINDS } from "../../../../../src/shared/report/report-block-diagram.ts"
import type { LeafComponent } from "../../../../../src/shared/report/report-block.ts"
import type { ReportOutlineLeaf } from "../../../../../src/shared/report/report-outline.ts"
import {
  code,
  draft,
  kinds,
  markdown,
  mermaid,
  note,
} from "../../../../fixture/report-draft-block.ts"

type Side = {
  readonly heading: string
  readonly kind: "mermaid"
  readonly source: string
}
type CompareLeaf = Extract<ReportOutlineLeaf, { readonly component: "Compare" }>

describe("reportViolations", () => {
  describe("mermaid は規約の2種だけ", () => {
    it("2種は違反にしない", () => {
      for (const kind of REPORT_MERMAID_KINDS) {
        expect(kinds(draft([mermaid(kind)]))).toEqual([])
      }
    })

    it("2種の外の種類は違反", () => {
      expect(reportViolations(draft([mermaid('pie\n  "a" : 1')]))).toEqual([
        { kind: "unknown-mermaid", count: 1 },
      ])
    })

    it("flowchart は旧い graph の書き出しも含めて違反にし、graph の塊は違反にしない", () => {
      const flowcharts = reportViolations(
        draft([mermaid("flowchart LR\n  a --> b"), mermaid("graph TD\n  a --> b")]),
      )
      expect(flowcharts).toEqual([{ kind: "unknown-mermaid", count: 2 }])
      expect(reportRejectionText(flowcharts)).toContain("`-->` は読めない")
      const graph: LeafComponent = {
        kind: "graph",
        title: "",
        direction: "TD",
        legend: [],
        source: "架空",
        fold: "",
        aside: "",
      }
      expect(kinds(draft([graph]))).toEqual([])
    })

    it("前後の Compare の mermaid の側も数える", () => {
      const side = (source: string): Side => ({ heading: "", kind: "mermaid", source })
      const compareFigure = (before: Side, after: Side): LeafComponent => ({
        kind: "compare",
        title: "",
        relation: "before-after",
        sides: [before, after],
        fold: "",
        aside: "",
      })
      expect(
        kinds(draft([compareFigure(side("sequenceDiagram"), side("stateDiagram-v2"))])),
      ).toEqual([])
      expect(
        reportViolations(
          draft([compareFigure(side("flowchart LR\n  a --> b"), side("sequenceDiagram"))]),
        ),
      ).toEqual([{ kind: "unknown-mermaid", count: 1 }])
    })

    it("graph の囲みが3階層以上は broken-graph にし、直し方を添える", () => {
      const violations = reportViolations(
        draft([
          {
            kind: "graph",
            title: "",
            direction: "TD",
            legend: [],
            source: "[甲]\n[乙]\n[丙]\nA\n[]\n[]\n[]",
            fold: "",
            aside: "",
          },
        ]),
      )

      expect(violations).toEqual([
        { kind: "broken-graph", count: 1, faults: [{ block: 1, line: 3 }] },
      ])
      expect(reportRejectionText(violations)).toContain("2階層まで")
    })

    it("graph の source に読めない行があれば broken-graph にし、位置だけで書き手の行は持たない", () => {
      const graph = (source: string): LeafComponent => ({
        kind: "graph",
        title: "",
        direction: "TD",
        legend: [],
        source,
        fold: "",
        aside: "",
      })
      const violations = reportViolations(
        draft([
          graph("A -> B: 語"),
          graph("A -> B\n\nA - B"),
          graph("秘密の一行 - 秘密の二行\nA"),
          graph("+ A\n- A"),
          graph("A | 説明\nB | 一 | 二"),
        ]),
      )
      expect(violations).toEqual([
        {
          kind: "broken-graph",
          count: 4,
          faults: [
            { block: 2, line: 3 },
            { block: 3, line: 1 },
            { block: 4, line: 2 },
            { block: 5, line: 2 },
          ],
        },
      ])
      const text = reportRejectionText(violations)
      expect(text).toContain("2個目の 3 行目、3個目の 1 行目、4個目の 2 行目、5個目の 2 行目")
      expect(text).toContain("A -> B: 語")
      expect(text).not.toContain("秘密")
    })

    it("箱が1つも無い graph は broken-graph の1か所で差し戻し、mermaid の記法は読み替えて数える", () => {
      const graph = (source: string): LeafComponent => ({
        kind: "graph",
        title: "",
        direction: "TD",
        legend: [],
        source,
        fold: "",
        aside: "",
      })
      expect(
        reportViolations(draft([graph("\n"), graph("a[始点] -->|渡す| b[終点]\nb --> a")])),
      ).toEqual([
        { kind: "broken-graph", count: 1, faults: [{ block: 1, line: 0 }] },
        { kind: "mermaid-graph-notation", count: 2 },
      ])
    })

    it("前後の Compare の graph の側も、Graph の部品と出現順（左が先）に数えて broken-graph の位置を返す", () => {
      const graphSide = (source: string) =>
        ({ heading: "", kind: "graph", direction: "TD", legend: [], source }) as const
      const violations = reportViolations(
        draft([
          {
            kind: "graph",
            title: "",
            direction: "TD",
            legend: [],
            source: "A -> B",
            fold: "",
            aside: "",
          },
          {
            kind: "compare",
            title: "",
            relation: "before-after",
            sides: [graphSide("A -> B: 語"), graphSide("A -> B\n秘密の一行 - 秘密の二行")],
            fold: "",
            aside: "",
          },
        ]),
      )

      expect(violations).toEqual([
        { kind: "broken-graph", count: 1, faults: [{ block: 3, line: 2 }] },
      ])
      expect(reportRejectionText(violations)).not.toContain("秘密")
    })

    it("カードの連鎖になる一本道の graph でも、legend に無い色の目印は unlegended-graph-tone にする", () => {
      const violations = reportViolations(
        draft([
          {
            kind: "graph",
            title: "",
            direction: "LR",
            legend: [{ tone: "a", label: "規約" }],
            source: "甲 @a\n乙 @b\n甲 -> 乙",
            fold: "",
            aside: "",
          },
        ]),
      )

      expect(violations).toEqual([
        { kind: "unlegended-graph-tone", count: 1, faults: [{ block: 1, tone: "b" }] },
      ])
    })

    it("検査に渡すソースは、単独の塊と側を出現順（前が先）に集める", () => {
      const side = (source: string): Side => ({ heading: "", kind: "mermaid", source })
      const single: ReportOutlineLeaf = {
        id: "a",
        component: "Mermaid",
        title: "",
        source: "A",
        fold: "",
        aside: "",
      }
      const pair: CompareLeaf = {
        id: "b",
        component: "Compare",
        title: "",
        relation: "before-after",
        sides: [side("B"), { heading: "", kind: "points", points: ["架空"] }],
        fold: "",
        aside: "",
      }
      const both: CompareLeaf = { ...pair, id: "c", sides: [side("C"), side("D")] }
      expect(mermaidSourcesOfLeaves([single, pair, both])).toEqual(["A", "B", "C", "D"])
    })

    it("%% の行と先頭の --- の設定は飛ばして種類を読む", () => {
      const source = ["---", "title: 架空", "---", "%% 架空", "sequenceDiagram"].join("\n")
      expect(kinds(draft([mermaid(source)]))).toEqual([])
    })
  })

  describe("逃げ道に塊の種類がある記法を書かない", () => {
    const notationsOf = (body: string) =>
      reportViolations(draft([markdown(body)])).flatMap((violation) =>
        violation.kind === "markdown-notation" ? violation.notations : [],
      )

    it("画像（![]() と <img>）は image の塊へ差し戻す", () => {
      expect(notationsOf("![架空の画面](https://example.invalid/a.png)")).toEqual(["image"])
      expect(notationsOf('<img src="/tmp/a.png" alt="架空">')).toEqual(["image"])
      expect(notationsOf("```markdown\n![架空](a.png)\n```")).toEqual(["code"])
    })

    it("見出し・表・箇条書き・note・stats・フェンス・mermaid・chart はそれぞれ違反", () => {
      expect(notationsOf("# 架空")).toEqual(["heading"])
      expect(notationsOf("## 架空")).toEqual(["heading"])
      expect(notationsOf("| 列 | 値 |\n| --- | --- |\n| a | 1 |")).toEqual(["table"])
      expect(notationsOf("- 架空の1\n- 架空の2")).toEqual(["list"])
      expect(notationsOf("1. 架空の1")).toEqual(["list"])
      expect(notationsOf('<div class="note note-warn">架空の注意。</div>')).toEqual(["note"])
      expect(notationsOf('<div class="note note-favor">架空のお願い。</div>')).toEqual(["note"])
      expect(notationsOf('<div class="stats"><div class="stat"><b>1</b>架空</div></div>')).toEqual([
        "stats",
      ])
      expect(notationsOf("```diff src/a.ts\n-a\n+b\n```")).toEqual(["code"])
      expect(notationsOf("```mermaid\nflowchart LR\n```")).toEqual(["mermaid"])
      expect(notationsOf("```chart\n{}\n```")).toEqual(["chart"])
    })

    it("数は記法の種類の数で、種類はまとめて1つの違反にする", () => {
      expect(reportViolations(draft([markdown("# 架空\n\n- 架空の1\n- 架空の2")]))).toEqual([
        { kind: "markdown-notation", count: 2, notations: ["heading", "list"] },
      ])
    })

    it("塊の種類が無い記法・### の見出しは違反にしない", () => {
      const body = [
        '<div class="cols"><div class="card">架空の案A</div><div class="card">架空の案B</div></div>',
        "",
        "> 架空の引用",
        "",
        "---",
        "",
        "### 架空の小見出し",
      ].join("\n")
      expect(kinds(draft([markdown(body)]))).toEqual([])
    })

    it("HTML の塊の中（複数の塊を畳む <details>・cols のカード）は見ない", () => {
      const body = [
        "<details><summary>架空の見出し</summary>",
        "",
        "- 架空の1",
        "- 架空の2",
        "",
        "```diff src/a.ts",
        "-a",
        "```",
        "",
        "</details>",
      ].join("\n")
      expect(kinds(draft([markdown(body)]))).toEqual([])
    })

    it("フェンスの中の記法は見ない", () => {
      expect(notationsOf("```text\n# 架空\n- 架空\n```")).toEqual(["code"])
    })

    it("インラインコードの <div> は容れ物にせず、そのあとの箇条書きを差し戻す", () => {
      expect(notationsOf("架空の `<div>` を使う。\n\n- 架空の1\n- 架空の2")).toEqual(["list"])
    })

    it("インラインコードの中の画像の記法は画像にしない", () => {
      expect(notationsOf("架空の `![架空](a.png)` の形。")).toEqual([])
    })

    it("1行に並べた cols の中の note は容れ物の中とみなす", () => {
      expect(notationsOf('<div class="cols"><div class="note">架空</div></div>')).toEqual([])
    })
  })

  describe("path 付きの code の塊はファイルと照合する", () => {
    const withFile = (
      blocks: readonly LeafComponent[],
      fileContents: ReadonlyMap<string, string>,
    ): ReportDraft => ({ ...draft(blocks), fileContents })

    it("中身がファイルの連続した一部と一致すれば違反にしない", () => {
      const report = withFile(
        [code("src/fixture-a.ts", "架空の1行目\n架空の2行目")],
        new Map([["src/fixture-a.ts", "先頭\n架空の1行目\n架空の2行目\n末尾"]]),
      )
      expect(kinds(report)).toEqual([])
    })

    it("1行でもファイルと違えば違反", () => {
      const report = withFile(
        [code("src/fixture-b.ts", "架空の1行目\n架空の2行目・改変")],
        new Map([["src/fixture-b.ts", "架空の1行目\n架空の2行目"]]),
      )
      expect(kinds(report)).toEqual(["code-mismatch"])
    })

    it("読めなかったファイル（fileContents に無い path）は違反にしない", () => {
      const report = withFile([code("src/fixture-not-found.ts", "架空の行")], new Map())
      expect(kinds(report)).toEqual([])
    })

    it("path が空文字なら照合しない", () => {
      const report = withFile(
        [code("", "架空の案の行")],
        new Map([["src/fixture-a.ts", "無関係な中身"]]),
      )
      expect(kinds(report)).toEqual([])
    })

    describe("marks の行の範囲", () => {
      const SOURCE = "架空の1行目\n架空の2行目\n架空の3行目\n"
      const marked = (lines: string, path = ""): LeafComponent => ({
        kind: "code",
        language: "text",
        path,
        source: SOURCE,
        marks: [{ lines, label: "架空の印" }],
        fold: "",
        aside: "",
      })

      it.each(["1", "2-3", " 3 "])("行数以内の %s は通す", (lines) => {
        expect(kinds(withFile([marked(lines)], new Map()))).toEqual([])
      })

      it.each(["4", "2-4", "0", "3-2", "二行目", ""])("%s は差し戻す", (lines) => {
        expect(kinds(withFile([marked(lines)], new Map()))).toEqual(["code-marks-range"])
      })

      it("path 付きの塊に marks を足しても code-mismatch は増えない", () => {
        const files = new Map([["src/fixture-m.ts", SOURCE]])
        expect(kinds(withFile([marked("1-2", "src/fixture-m.ts")], files))).toEqual([])
      })

      it("文面は行数の外か読めない形だと言う", () => {
        const rejection = reportRejectionText(reportViolations(withFile([marked("9")], new Map())))
        expect(rejection).toContain("marks")
      })
    })

    it("他の規約違反と同じ report にあれば、1回の差し戻しで両方返る", () => {
      const report = withFile(
        [note(), note(), note(), code("src/fixture-e.ts", "架空の行")],
        new Map([["src/fixture-e.ts", "架空の別の行"]]),
      )
      expect(kinds(report)).toEqual(["too-many-notes", "code-mismatch"])
    })
  })
})
