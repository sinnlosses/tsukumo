import { cleanup, screen, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { newLeafHtml, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

const CHAIN = "甲 | 説明 @a\n+ 乙\n丙\n甲 -> 乙: 渡す @b\n~ 乙 -> 丙"

const FOLD = [
  "[甲の群]",
  "入口 | 架空の呼び出しを送る",
  "直し | 直す欄だけ",
  "[]",
  "[乙の群 @c]",
  "検査 | 省いた欄は引き継ぐ",
  "判定 | 関門を上から順に",
  "通過",
  "記録",
  "[]",
  "整形",
  "描画",
  "出口",
  "関所 | 呼ばずに止まろうとしたとき",
  "入口 -> 検査: 渡す",
  "検査 -> 判定: 揃える",
  "判定 -> 通過: 違反なし",
  "通過 -> 記録",
  "記録 -> 整形",
  "整形 -> 描画",
  "描画 -> 出口",
  "直し <- 判定: 違反あり",
  "検査 <- 直し: 呼び直す",
  "入口 <- 関所: 呼び直させる",
].join("\n")

const BRANCH = "甲 -> 乙: 分ける\n甲 -> 丙\n丙 | 説明 -> 丁"

function pair(source: string, legend: readonly { tone: "a" | "b"; label: string }[]) {
  const fields = { title: "架空の図", direction: "LR" as const, legend: [...legend], source }
  return {
    block: { kind: "graph", ...fields, fold: "", aside: "" } as const,
    part: { id: "g1", component: "Graph", ...fields, fold: "", aside: "" } as const,
  }
}

describe("Graph の部品", () => {
  it("5 ノード以下の一本道はカードの連鎖で、節の名前・辺の字と凡例を描く", () => {
    const { container } = renderDirectLeaf(pair(CHAIN, [{ tone: "a", label: "架空の色" }]).part)
    const chain = screen.getByRole("list", { name: "連鎖" })

    expect(
      within(chain)
        .getAllByRole("listitem")
        .map((card) => card.textContent),
    ).toEqual(["甲説明", "乙", "丙"])
    expect(chain.textContent).toContain("渡す")
    expect(container.textContent).toContain("架空の色")
  })

  it("主経路の長い図は折り返しの svg で描く", () => {
    const { block, part } = pair(FOLD, [])

    expect(newLeafHtml(block, part)).toContain("data-graph")
  })

  it("カードの連鎖の凡例には形の見本を出さず、同じ形の並びの折り返しの図の凡例には出す", () => {
    const shapes = "(甲)\n乙\n(甲) -> 乙"
    const chainView = renderDirectLeaf(pair(shapes, []).part)

    expect(chainView.container.textContent).not.toContain("入口・出口")
    cleanup()

    const foldView = renderDirectLeaf(
      pair(`${shapes}\n乙 -> 丙\n丙 -> 丁\n丁 -> 戊\n戊 -> 己`, []).part,
    )

    expect(foldView.container.textContent).toContain("入口・出口")
    expect(foldView.container.textContent).toContain("処理")
  })

  it("帯の配置の凡例の分岐の見本は、図と同じ六角形になる", () => {
    const source = "甲 -> {乙?}\n{乙?} -> 丙\n丙 -> 丁\n丁 -> 戊\n戊 -> 己"
    const { container } = renderDirectLeaf(pair(source, []).part)

    const item = [...container.querySelectorAll("[data-figure-legend] > *")].find(
      ({ textContent }) => textContent === "分岐",
    )

    expect(item?.querySelector("polygon")?.getAttribute("points")?.split(" ")).toHaveLength(6)
    expect(container.querySelector("svg[data-graph]")).not.toBeNull()
  })

  it.each([
    ["カードの連鎖", CHAIN, "ol"],
    ["折り返しの svg", FOLD, ":has(> svg[data-graph])"],
    ["mermaid", BRANCH, "pre.mermaid-figure"],
  ])("%s の凡例は図の直後に1つ置く", (_, source, figure) => {
    const { container } = renderDirectLeaf(pair(source, [{ tone: "a", label: "架空の色" }]).part)
    const legends = container.querySelectorAll("[data-figure-legend]")

    expect(legends).toHaveLength(1)
    expect(legends[0]?.previousElementSibling?.matches(figure)).toBe(true)
  })

  it.each([
    ["カードの連鎖", CHAIN],
    ["折り返しの svg", FOLD.replace("[乙の群 @c]", "[乙の群] @c")],
    ["mermaid", "甲 -> 乙\n甲 -> 丙"],
  ])("%s でも、読めない行が残った図の下にだけ、その行数を出す", (_, source) => {
    renderDirectLeaf(pair(source, []).part)
    expect(screen.queryByText(/読めなかった行/)).toBeNull()
    cleanup()

    renderDirectLeaf(pair(`${source}\n架空の行 => 別の行\n架空: 語`, []).part)
    expect(screen.getByText("読めなかった行 2 行")).toBeDefined()
  })

  it("それ以外は mermaid の描画に回る", () => {
    const { block, part } = pair(BRANCH, [])

    expect(newLeafHtml(block, part)).toContain('class="mermaid-figure')
  })
})
