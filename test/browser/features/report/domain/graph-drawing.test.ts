import { describe, expect, it } from "vitest"

import { graphDrawingOf } from "../../../../../src/browser/features/report/domain/graph-drawing.ts"
import { graphFoldDrawingOf } from "../../../../../src/browser/features/report/domain/graph-fold-html.ts"
import { graphFoldFigure } from "../../../../../src/browser/features/report/domain/graph-fold.ts"
import { graphLegendItemsOf } from "../../../../../src/browser/features/report/domain/report-graph-markdown.ts"
import { reportImageProps } from "../../../../../src/shared/report/report-image-markdown.ts"
import { graphMarkdown } from "../../../../fixture/report-markdown.ts"

const graphOf = (source: string) => ({
  kind: "graph" as const,
  title: "",
  direction: "LR" as const,
  legend: [],
  source,
  fold: "",
  aside: "",
})

const LONG = [
  "入口 | 架空の呼び出しを送る",
  "検査 | 省いた欄は引き継ぐ",
  "判定",
  "通過",
  "記録",
  "整形",
  "描画",
  "出口",
  "入口 -> 検査: 渡す",
  "検査 -> 判定",
  "判定 -> 通過",
  "通過 -> 記録",
  "記録 -> 整形",
  "整形 -> 描画",
  "描画 -> 出口",
].join("\n")

describe("graphDrawingOf", () => {
  it("5 ノード以下の一本道はカードの連鎖", () => {
    const drawing = graphDrawingOf(graphOf("甲 -> 乙: 渡す\n乙 -> 丙"))

    expect(drawing.kind).toBe("chain")
    expect(drawing.kind === "chain" ? drawing.chain.map((item) => item.kind) : []).toEqual([
      "card",
      "arrow",
      "card",
      "arrow",
      "card",
    ])
  })

  it("6 ノード以上の長い主経路で折り返して置ける図は折り返し", () => {
    expect(graphDrawingOf(graphOf(LONG)).kind).toBe("fold")
  })

  it("分岐のある図は mermaid", () => {
    const drawing = graphDrawingOf(graphOf("甲 -> 乙\n甲 -> 丙"))

    expect(drawing.kind).toBe("mermaid")
  })

  it("選び方は Markdown の組み立てと同じ（連鎖は card-chain、折り返しは data-graph、他は mermaid のフェンス）", () => {
    expect(graphMarkdown("甲 -> 乙")).toContain("card-chain")
    expect(graphMarkdown(LONG)).toContain("data-graph")
    expect(graphMarkdown("甲 -> 乙\n甲 -> 丙")).toContain("```mermaid")
  })
})

describe("graphFoldDrawingOf", () => {
  it("箱・線・囲みが図の値と同じ数だけ残る", () => {
    const figure = graphFoldFigure(LONG)

    expect(figure).toBeDefined()
    if (figure === undefined) return
    const drawing = graphFoldDrawingOf(figure)

    expect(drawing.boxes).toHaveLength(figure.boxes.length)
    expect(drawing.paths).toHaveLength(figure.paths.length)
    expect(drawing.frames).toHaveLength(figure.frames.length)
  })
})

describe("graphLegendItemsOf", () => {
  it("変えた印・戻り道・色の目印を値で返し、withShapes が偽なら形を出さない", () => {
    const block = {
      ...graphOf("[]\n+ 甲\n乙 | 説明\n丙\n甲 -> 乙\n乙 -> 丙\n丙 <- 乙"),
      legend: [{ tone: "a" as const, label: "架空の色" }],
    }

    expect(graphLegendItemsOf(block, false).map((item) => item.kind)).toEqual([
      "change",
      "change",
      "change",
      "return",
      "tone",
    ])
  })
})

describe("reportImageProps", () => {
  const shelved = {
    kind: "shelved",
    toolUseId: "tool_1",
    sizes: [{ path: "a.png", width: 10, height: 20 }],
    unshelved: ["b.png"],
  } as const

  it("置き場にある画像は src と寸法、置き場に置けなかった・置き場が無いときは src を持たない", () => {
    expect(reportImageProps(shelved, "a.png")).toEqual({
      src: "/report-image/tool_1/a.png",
      size: { width: 10, height: 20 },
    })
    expect(reportImageProps(shelved, "b.png").src).toBeUndefined()
    expect(reportImageProps({ kind: "none" }, "a.png").src).toBeUndefined()
  })
})
