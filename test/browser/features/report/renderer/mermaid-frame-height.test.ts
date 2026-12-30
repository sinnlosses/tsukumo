import { describe, expect, it } from "vitest"

import { mermaidFrameHeight } from "../../../../../src/browser/features/report/renderer/mermaid-frame-height.ts"

describe("mermaidFrameHeight", () => {
  it("縦の flowchart は、いちばん長い道の段数から高さを寄せる", () => {
    expect(mermaidFrameHeight("flowchart TD\n  A --> B\n  B --> C")).toBe(268)
    expect(mermaidFrameHeight("flowchart TD\n  A --> B --> C --> D")).toBe(366)
    expect(
      mermaidFrameHeight("flowchart TD\n  R --> A\n  R --> B\n  R --> C\n  style R fill:#000"),
    ).toBe(170)
  })

  it("輪のある flowchart でも止まる", () => {
    expect(mermaidFrameHeight("flowchart TD\n  A --> B\n  B --> A")).toBe(170)
  })

  it("sequenceDiagram はメッセージの数から寄せる", () => {
    expect(mermaidFrameHeight("sequenceDiagram\n  A->>B: x\n  B-->>A: y")).toBe(189)
  })

  it("sequenceDiagram の長い字は、登場者の間隔で折り返す行の分だけ高くする", () => {
    const long = "架空の注文の内容と数量をまとめて送る"
    const oneLine = mermaidFrameHeight("sequenceDiagram\n  A->>B: 送る")

    expect(mermaidFrameHeight(`sequenceDiagram\n  A->>B: ${long}`)).toBe(oneLine + 20)
    expect(mermaidFrameHeight("sequenceDiagram\n  A->>B: 送る<br/>待つ")).toBe(oneLine + 20)
  })

  it("離れた登場者への矢印は、宣言の順で数えた列の幅まで折り返さない", () => {
    const participants = "sequenceDiagram\n  participant A as 甲\n  actor B\n  participant C"
    const long = "架空の注文の内容と数量をまとめて送る"

    expect(mermaidFrameHeight(`${participants}\n  A->>+C: ${long}`)).toBe(
      mermaidFrameHeight(`${participants}\n  A->>C: 送る`),
    )
  })

  it("登場者の列は、宣言が途中にあっても、宣言・覚え書き・矢印に初めて出た順に数える", () => {
    const long = "架空の注文の内容と数量をまとめて送る"
    const arrows = [`A->>B: ${long}`, `B->>C: ${long}`]
    const declaredFirst = ["participant A", "participant B", "participant C", ...arrows]
    const declaredLate = [arrows[0], "participant C", arrows[1]]
    const noted = ["Note over A,B: 架空", "participant C", ...arrows]
    const heightOf = (lines: readonly unknown[]): number =>
      mermaidFrameHeight(["sequenceDiagram", ...lines].join("\n  "))

    expect(heightOf(declaredLate)).toBe(heightOf(declaredFirst))
    expect(heightOf(noted)).toBe(heightOf(declaredFirst))
  })

  it("横の flowchart は、同じ段に並ぶノードの最大数から高さを寄せる", () => {
    expect(mermaidFrameHeight("flowchart LR\n  A --> B --> C")).toBe(66)
    expect(mermaidFrameHeight("flowchart LR\n  A --> B\n  A --> C")).toBe(166)
    expect(mermaidFrameHeight("flowchart RL\n  A --> B\n  A --> C\n  A --> D")).toBe(266)
  })

  it("横の flowchart の段は、輪の戻り道を数えずに分ける", () => {
    expect(mermaidFrameHeight("flowchart LR\n  A --> B\n  B --> C\n  C --> A")).toBe(66)
  })

  it("判定のひし形がある横の flowchart は、ひし形の高さより低くしない", () => {
    const two = 'flowchart LR\n  a["甲"]\n  d{"判定"}\n  a --> d\n  d --> b\n  d --> c'

    expect(mermaidFrameHeight(two)).toBe(148)
    expect(mermaidFrameHeight(`${two}\n  d --> e`)).toBe(208)
  })

  it("読めない図は行数の目安に落とす", () => {
    expect(mermaidFrameHeight("flowchart LR\n  A")).toBe(66)
    expect(mermaidFrameHeight('pie\n  "a": 1')).toBe(66)
  })
})
