import { describe, expect, it } from "vitest"

import {
  type HubView,
  type HubViewInput,
  nextView,
  settleView,
} from "../../../../../../src/browser/components/page/hub/domain/hub-view.ts"

const PORTS = [7001, 7002, 7003]

const GRID: HubView = { view: "grid", room: 7002 }
const LIST: HubView = { view: "list", room: 7002 }
const FULL: HubView = { view: "full", room: 7002 }
const same = "same"
type Expected = HubView | typeof same

// 入力, 格子, 一覧(r), 全面(r)。r は 7002（ADR 0152 論点 2 の遷移の表）
const TABLE: readonly (readonly [string, HubViewInput, Expected, Expected, Expected])[] = [
  [
    "番号 n (n≠r)",
    { kind: "open", port: 7003 },
    { view: "list", room: 7003 },
    { view: "list", room: 7003 },
    { view: "full", room: 7003 },
  ],
  [
    "番号 n (n=r)",
    { kind: "open", port: 7002 },
    { view: "list", room: 7002 },
    { view: "grid", room: 7002 },
    { view: "grid", room: 7002 },
  ],
  [
    "答え待ちへ移る（別の部屋）",
    { kind: "jump", port: 7003 },
    { view: "list", room: 7003 },
    { view: "list", room: 7003 },
    { view: "full", room: 7003 },
  ],
  ["答え待ちへ移る（選んでいる部屋）", { kind: "jump", port: 7002 }, LIST, LIST, FULL],
  ["⌃⌥0", { kind: "close" }, same, GRID, GRID],
  ["格子のページでの ⌥⌥", { kind: "page-toggle" }, LIST, GRID, GRID],
  ["マスの開く", { kind: "cell-open", port: 7003 }, { view: "list", room: 7003 }, same, same],
  [
    "サイドバーの行 n",
    { kind: "row", port: 7003 },
    { view: "list", room: 7003 },
    { view: "list", room: 7003 },
    same,
  ],
  ["切り替えの格子", { kind: "switch-grid" }, same, GRID, GRID],
  ["切り替えの一覧", { kind: "switch-list" }, LIST, same, LIST],
  ["全面に広げる", { kind: "expand" }, same, FULL, same],
  ["一覧に戻る", { kind: "collapse" }, same, same, LIST],
]

describe("nextView", () => {
  it.each(
    TABLE.flatMap(
      ([name, input, grid, list, full]) =>
        [
          [`${name} は格子で`, GRID, input, grid],
          [`${name} は一覧で`, LIST, input, list],
          [`${name} は全面で`, FULL, input, full],
        ] as const,
    ),
  )("%s", (_, state, input, expected) => {
    const next = nextView(state, input, PORTS)

    if (expected === same) {
      expect(next).toBe(state)
    } else {
      expect(next).toEqual(expected)
      expect(next).not.toBe(state)
    }
  })

  it.each([
    { kind: "open", port: 9999 },
    { kind: "jump", port: 9999 },
    { kind: "cell-open", port: 9999 },
    { kind: "row", port: 9999 },
  ] as const)("並びに無い port の入力 $kind は変えない", (input) => {
    expect(nextView(GRID, input, PORTS)).toBe(GRID)
    expect(nextView(LIST, input, PORTS)).toBe(LIST)
  })
})

describe("settleView", () => {
  it("並びにある部屋の表示は渡した値そのもの", () => {
    expect(settleView(FULL, PORTS)).toBe(FULL)
  })

  it.each([
    ["覚えた表示が無い", "unset"],
    ["並びに無い部屋", { view: "list", room: 9999 }],
  ] as const)("%sなら格子と先頭の部屋", (_, view) => {
    expect(settleView(view, PORTS)).toEqual({ view: "grid", room: 7001 })
  })

  it("部屋が0件なら no-room", () => {
    expect(settleView(LIST, [])).toBe("no-room")
    expect(settleView("unset", [])).toBe("no-room")
  })
})
