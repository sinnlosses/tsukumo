// 格子のページの、表示の状態の遷移と sessionStorage への写しの断片を、`node:vm` で評価して確かめる。

import { createContext, runInContext } from "node:vm"

import { describe, expect, it } from "vitest"

import { roomViewScript } from "../../../scripts/hub/room-view-script.ts"

const PORTS = [7001, 7002, 7003]
const VIEW_KEY = "tsukumo-hub-view"

type View = "grid" | "list" | "full"
type State = { readonly view: View; readonly room: number }

function load(storage: Record<string, string> = {}, throwing = false) {
  const context = createContext({
    JSON,
    sessionStorage: {
      getItem: (key: string) => {
        if (throwing) throw new Error("denied")
        return storage[key]
      },
      setItem: (key: string, value: string) => {
        if (throwing) throw new Error("denied")
        storage[key] = value
      },
    },
  })
  runInContext(roomViewScript(), context)
  const evaluate = (expression: string): State => {
    const value: unknown = JSON.parse(JSON.stringify(runInContext(expression, context)))
    if (!isState(value)) throw new Error("状態の形でない")
    return value
  }
  return {
    storage,
    nextView: (state: State, input: { kind: string; port?: number }): State =>
      evaluate(
        `nextView(${JSON.stringify(state)}, ${JSON.stringify(input)}, ${JSON.stringify(PORTS)})`,
      ),
    readSavedView: (): State => evaluate(`readSavedView(${JSON.stringify(PORTS)})`),
    saveView: (state: State): void => {
      runInContext(`saveView(${JSON.stringify(state)})`, context)
    },
  }
}

function isState(value: unknown): value is State {
  return (
    typeof value === "object" &&
    value !== null &&
    "view" in value &&
    (value.view === "grid" || value.view === "list" || value.view === "full") &&
    "room" in value &&
    typeof value.room === "number"
  )
}

const GRID: State = { view: "grid", room: 7002 }
const LIST: State = { view: "list", room: 7002 }
const FULL: State = { view: "full", room: 7002 }
const same = "same"
type Expected = State | typeof same

const TABLE: readonly (readonly [
  string,
  { kind: string; port?: number },
  Expected,
  Expected,
  Expected,
])[] = [
  // 入力, 格子, 一覧(r), 全面(r)。r は 7002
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
  ["答え待ちへ移る（選んでいる部屋）", { kind: "jump", port: 7002 }, LIST, same, same],
  ["⌃⌥0", { kind: "close" }, GRID, GRID, GRID],
  ["格子のページでの ⌥⌥", { kind: "page-toggle" }, LIST, GRID, GRID],
  ["マスの開く", { kind: "cell-open", port: 7003 }, { view: "list", room: 7003 }, same, same],
  [
    "サイドバーの行 n",
    { kind: "row", port: 7003 },
    { view: "list", room: 7003 },
    { view: "list", room: 7003 },
    same,
  ],
  ["切り替えの格子", { kind: "switch-grid" }, GRID, GRID, GRID],
  ["切り替えの一覧", { kind: "switch-list" }, LIST, LIST, LIST],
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
    const next = load().nextView(state, input)

    expect(next).toEqual(expected === same ? state : expected)
  })

  it("並びに無い port の入力は変えない", () => {
    expect(load().nextView(GRID, { kind: "row", port: 9999 })).toEqual(GRID)
  })
})

describe("readSavedView / saveView", () => {
  it("写した表示と部屋を、並びにある port なら戻す", () => {
    const page = load()
    page.saveView({ view: "full", room: 7003 })

    expect(JSON.parse(page.storage[VIEW_KEY] ?? "null")).toEqual({ view: "full", port: 7003 })
    expect(page.readSavedView()).toEqual({ view: "full", room: 7003 })
  })

  it.each([
    ["並びに無い port", JSON.stringify({ view: "list", port: 9999 })],
    ["壊れた値", "{"],
    ["知らない表示", JSON.stringify({ view: "wide", port: 7002 })],
    ["port が数でない", JSON.stringify({ view: "list", port: "7002" })],
    ["JSON が配列", "[]"],
  ])("%sなら格子と先頭の部屋", (_, saved) => {
    expect(load({ [VIEW_KEY]: saved }).readSavedView()).toEqual({ view: "grid", room: 7001 })
  })

  it("鍵が無ければ格子と先頭の部屋", () => {
    expect(load().readSavedView()).toEqual({ view: "grid", room: 7001 })
  })

  it("sessionStorage が投げても既定に落ち、写しも投げない", () => {
    const page = load({}, true)

    expect(page.readSavedView()).toEqual({ view: "grid", room: 7001 })
    expect(() => page.saveView(LIST)).not.toThrow()
  })
})
