// 行の「⋯」のメニューの断片のうち、矢印キーで移る先の項目の決め方を `node:vm` で評価して確かめる。

import { createContext, runInContext } from "node:vm"

import { describe, expect, it } from "vitest"

import { roomMenuScript } from "../../../scripts/hub/room-menu-script.ts"

function load(): (key: string, index: number, count: number) => unknown {
  const context = createContext({ document: { querySelectorAll: () => [] } })
  runInContext(roomMenuScript(), context)
  return (key, index, count) =>
    runInContext(
      `nextMenuItemIndex(${JSON.stringify(key)}, ${String(index)}, ${String(count)})`,
      context,
    )
}

describe("nextMenuItemIndex", () => {
  it.each([
    ["↓ は次の項目", "ArrowDown", 0, 1],
    ["最後の項目で ↓ は最初へ折り返す", "ArrowDown", 2, 0],
    ["どの項目にもいないときの ↓ は最初", "ArrowDown", -1, 0],
    ["↑ は前の項目", "ArrowUp", 2, 1],
    ["最初の項目で ↑ は最後へ折り返す", "ArrowUp", 0, 2],
    ["Home は最初", "Home", 1, 0],
    ["End は最後", "End", 0, 2],
  ])("%s", (_, key, index, expected) => {
    expect(load()(key, index, 3)).toBe(expected)
  })

  it.each(["Enter", "Escape", "Tab", "1", "ArrowLeft"])("%s は扱わない", (key) => {
    expect(load()(key, 0, 3)).toBeUndefined()
  })

  it("項目が無ければどのキーも扱わない", () => {
    expect(load()("ArrowDown", -1, 0)).toBeUndefined()
  })
})
