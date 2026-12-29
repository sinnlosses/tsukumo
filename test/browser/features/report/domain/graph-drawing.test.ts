import { describe, expect, it } from "vitest"

import { reportImageProps } from "../../../../../src/browser/domain/report/report-image-source.ts"
import {
  compareGraphDrawingsOf,
  graphDrawingOf,
} from "../../../../../src/browser/features/report/domain/graph-drawing.ts"
import { graphFoldDrawingOf } from "../../../../../src/browser/features/report/domain/graph-fold-html.ts"
import { graphFoldFigure } from "../../../../../src/browser/features/report/domain/graph-fold.ts"
import { graphLegendItemsOf } from "../../../../../src/browser/features/report/domain/graph-mermaid-source.ts"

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
})

describe("compareGraphDrawingsOf", () => {
  const chainOf = (count: number) =>
    graphOf(
      Array.from({ length: count - 1 }, (_, at) => `段${String(at)} -> 段${String(at + 1)}`).join(
        "\n",
      ),
    )
  // 段を飛ばす矢印があるので帯に置けない。
  const skipping = graphOf("甲 -> 乙\n乙 -> 丙\n甲 -> 丙")

  it.each([
    ["6段と6段は帯", "before-after", chainOf(6), chainOf(6), "fold"],
    ["5段と6段は帯", "before-after", chainOf(5), chainOf(6), "fold"],
    ["5段と5段は mermaid", "before-after", chainOf(5), chainOf(5), "mermaid"],
    ["片側が帯に置けなければ両側 mermaid", "before-after", skipping, chainOf(6), "mermaid"],
    ["versus は mermaid", "versus", chainOf(6), chainOf(6), "mermaid"],
  ] as const)("%s", (_name, relation, before, after, kind) => {
    const drawings = compareGraphDrawingsOf(relation, before, after)

    expect([drawings.before?.kind, drawings.after?.kind]).toEqual([kind, kind])
  })

  it("帯は側の箱の幅に収まる組み方を選ぶ", () => {
    // 1枚の図の器の幅なら1本の帯に並び、側の箱には収まらない長さの名前。
    const named = (names: readonly string[]) =>
      graphOf(
        names
          .slice(1)
          .map((name, at) => `架空の${names[at] ?? ""} -> 架空の${name}`)
          .join("\n"),
      )
    const five = named(["返品の受付", "理由の確認", "回収の手配", "返金の処理", "完了の通知"])
    const six = named([
      "返品の受付",
      "理由の確認",
      "回収の手配",
      "現物の検品",
      "返金の処理",
      "完了の通知",
    ])

    const { before } = compareGraphDrawingsOf("before-after", five, six)

    expect(before?.kind === "fold" && before.figure.width <= 660).toBe(true)
  })

  it("もう片側が graph でなければ mermaid", () => {
    const drawings = compareGraphDrawingsOf("before-after", chainOf(6))

    expect(drawings.before?.kind).toBe("mermaid")
    expect(drawings.after).toBeUndefined()
  })
})

describe("graphFoldDrawingOf", () => {
  it("箱・線・帯・結合子が図の値と同じ数だけ残る", () => {
    const figure = graphFoldFigure(LONG)

    expect(figure).toBeDefined()
    if (figure === undefined) return
    const drawing = graphFoldDrawingOf(figure)

    expect(drawing.boxes).toHaveLength(figure.boxes.length)
    expect(drawing.paths).toHaveLength(figure.paths.length)
    expect(drawing.bands).toHaveLength(figure.bands.length)
    expect(drawing.connectors).toHaveLength(figure.connectors.length)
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
    unshelved: [{ path: "b.png", cause: "missing" }],
  } as const

  it("格納先にある画像は src と寸法、格納先に置けなかった・格納先が無いときは src を持たない", () => {
    expect(reportImageProps(shelved, "a.png")).toEqual({
      src: "/report-image/tool_1/a.png",
      size: { width: 10, height: 20 },
    })
    expect(reportImageProps(shelved, "b.png").src).toBeUndefined()
    expect(reportImageProps({ kind: "none" }, "a.png").src).toBeUndefined()
  })
})
