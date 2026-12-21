import { render, screen } from "@testing-library/react"
import { beforeAll, describe, expect, it } from "vitest"

import { FigureLeaves } from "../../../../src/browser/features/report/figure-leaf-list.tsx"
import { loadMarkdown } from "../../../../src/browser/features/report/markdown.tsx"
import type { FigureBlock } from "../../../../src/shared/report/report-block.ts"
import { stubIntersectionObserver } from "../../../fixture/intersection.ts"

beforeAll(async () => {
  stubIntersectionObserver(false)
  await loadMarkdown()
})

function tableBlock(title: string, columns: readonly string[]): FigureBlock {
  return {
    kind: "table",
    title,
    columns,
    rows: [columns.map((column) => `${column}の架空の値`)],
    rest: "",
    legend: [],
    fold: "",
    aside: "",
  }
}

function graphBlock(title: string): FigureBlock {
  return {
    kind: "graph",
    title,
    direction: "LR",
    source: "架空の受付 -> 架空の保存",
    legend: [],
    fold: "",
    aside: "",
  }
}

const FIGURES = [
  [
    "list",
    {
      kind: "list",
      style: "bullet",
      items: [
        {
          label: "",
          text: "架空の箇条",
          done: false,
          source: "",
          branch: "",
          branchTone: "warn",
        },
      ],
      fold: "",
      aside: "",
    },
    "架空の箇条",
  ],
  ["table", tableBlock("架空の表の題", ["架空の列甲", "架空の列乙"]), "架空の列乙の架空の値"],
  [
    "compare",
    {
      kind: "compare",
      title: "架空の比べる題",
      relation: "versus",
      sides: [
        { kind: "points", heading: "架空の手元", points: ["架空の速い"] },
        { kind: "points", heading: "架空の共有", points: ["架空の遅い"] },
      ],
      fold: "",
      aside: "",
    },
    "架空の共有",
  ],
  [
    "mermaid",
    {
      kind: "mermaid",
      title: "架空の順序の題",
      source: "sequenceDiagram\n  甲->>乙: 架空",
      fold: "",
      aside: "",
    },
    "架空の順序の題",
  ],
  ["graph", graphBlock("架空のつながりの題"), "架空の保存"],
  [
    "code",
    {
      kind: "code",
      language: "ts",
      path: "",
      source: "const fictional = 1",
      marks: [],
      fold: "",
      aside: "",
    },
    "const fictional = 1",
  ],
  [
    "image",
    {
      kind: "image",
      path: "/tmp/架空の画面.png",
      caption: "架空の画面の題",
      notes: [],
      fold: "",
      aside: "",
    },
    "架空の画面の題",
  ],
] as const satisfies readonly (readonly [FigureBlock["kind"], FigureBlock, string])[]

function renderFigures(blocks: readonly FigureBlock[]): HTMLElement {
  return render(
    <div data-report-region="section">
      <FigureLeaves blocks={blocks} imageSource={{ kind: "none" }} />
    </div>,
  ).container
}

describe("FigureLeaves", () => {
  it.each(FIGURES)("%s の図を内容部品で描く", (_kind, block, text) => {
    const container = renderFigures([block])

    expect(container.textContent).toContain(text)
  })

  it("表と図は種類ごとに並びの順で番号を振る", () => {
    renderFigures([
      tableBlock("架空の一つ目の表", ["架空の列甲", "架空の列乙"]),
      graphBlock("架空の一つ目の図"),
      tableBlock("架空の二つ目の表", ["架空の列丙", "架空の列丁"]),
      graphBlock("架空の二つ目の図"),
    ])

    expect(screen.getByRole("figure", { name: /^表1\s*架空の一つ目の表$/ })).toBeDefined()
    expect(screen.getByRole("figure", { name: /^図1\s*架空の一つ目の図$/ })).toBeDefined()
    expect(screen.getByRole("figure", { name: /^表2\s*架空の二つ目の表$/ })).toBeDefined()
    expect(screen.getByRole("figure", { name: /^図2\s*架空の二つ目の図$/ })).toBeDefined()
  })

  it("部品として読み直せない図は描かず、ほかの図の番号は描かない図も数えて振る", () => {
    const container = renderFigures([
      tableBlock("架空の列が一つの表", ["架空の列甲"]),
      tableBlock("架空の残る表", ["架空の列乙", "架空の列丙"]),
    ])

    expect(container.textContent).not.toContain("架空の列が一つの表")
    expect(screen.getByRole("figure", { name: /^表2\s*架空の残る表$/ })).toBeDefined()
  })
})
