import { describe, expect, it } from "vitest"

import { cardChainOf } from "../../../../../src/browser/features/report/domain/card-chain-markdown.ts"

const chain = (names: readonly string[]): string =>
  names
    .slice(1)
    .map((name, index) => `${names[index] ?? ""} -> ${name}`)
    .join("\n")

/** カードの連鎖に並んだノードの名前（上から順）。一本道でなければ `undefined`。 */
const cardNamesOf = (source: string): readonly string[] | undefined =>
  cardChainOf(source)?.flatMap((item) => (item.kind === "card" ? [item.name] : []))

describe("cardChainOf の一本道の判定", () => {
  it("2〜5 ノードの一本道は、始点から辿った順にカードを並べる（書いた順に依らない）", () => {
    expect(cardNamesOf("乙 -> 丙\n甲 -> 乙")).toEqual(["甲", "乙", "丙"])
    expect(cardNamesOf(chain(["a", "b", "c", "d", "e"]))).toEqual(["a", "b", "c", "d", "e"])
  })

  it.each([
    ["6 ノード", chain(["a", "b", "c", "d", "e", "f"])],
    ["分岐のノード {}", "a -> {b?}\n{b?} -> c"],
    ["分岐（出次数2）", "a -> b\na -> c"],
    ["合流（入次数2）", "a -> c\nb -> c"],
    ["囲みあり", "[群]\na\n[]\na -> b"],
    ["点線あり", "a -> b\nb -.> c"],
    ["ノードが1つ", "a"],
    ["輪", "a -> b\nb -> a"],
  ])("%s は一本道ではないので undefined", (_, source) => {
    expect(cardChainOf(source)).toBeUndefined()
  })
})

describe("cardChainOf", () => {
  it("名前・説明・色の目印・エッジのラベルを、カードと矢印が交互の並びにする", () => {
    expect(cardChainOf("甲 | 説明 <b> @a\n甲 -> 乙: 渡す\n乙")).toEqual([
      { kind: "card", change: "unchanged", tone: "a", name: "甲", note: "説明 <b>" },
      { kind: "arrow", change: "unchanged", tone: "none", label: "渡す" },
      { kind: "card", change: "unchanged", tone: "none", name: "乙", note: "" },
    ])
  })

  it("行頭の + ~ をノードとエッジの印にし、エッジの色の目印を矢印に持たせる", () => {
    expect(cardChainOf("+ 甲\n甲 -> 乙: 渡す @a\n~ 乙 -> 丙 @b")).toEqual([
      { kind: "card", change: "added", tone: "none", name: "甲", note: "" },
      { kind: "arrow", change: "unchanged", tone: "a", label: "渡す" },
      { kind: "card", change: "unchanged", tone: "none", name: "乙", note: "" },
      { kind: "arrow", change: "changed", tone: "b", label: "" },
      { kind: "card", change: "unchanged", tone: "none", name: "丙", note: "" },
    ])
  })
})
