// 格子のページの、一覧の幅の可動域と localStorage への写しの断片を、`node:vm` で評価して確かめる。

import { createContext, runInContext } from "node:vm"

import { describe, expect, it } from "vitest"

import { listWidthScript } from "../../../scripts/hub/list-width-script.ts"

const WIDTH_KEY = "tsukumo-hub-list-width"

function load(storage: Record<string, string> = {}, throwing = false) {
  const context = createContext({
    JSON,
    Math,
    Number,
    String,
    localStorage: {
      getItem: (key: string) => {
        if (throwing) throw new Error("denied")
        return storage[key]
      },
      setItem: (key: string, value: string) => {
        if (throwing) throw new Error("denied")
        storage[key] = value
      },
      removeItem: (key: string) => {
        if (throwing) throw new Error("denied")
        delete storage[key]
      },
    },
  })
  runInContext(listWidthScript(), context)
  const evaluate = (expression: string): unknown => runInContext(expression, context)
  return {
    storage,
    listWidthRange: (viewportWidth: number, saved?: number): unknown =>
      JSON.parse(
        JSON.stringify(
          evaluate(
            `listWidthRange(${saved === undefined ? "undefined" : String(saved)}, ${String(viewportWidth)})`,
          ),
        ),
      ),
    readSavedListWidth: (): unknown => evaluate("readSavedListWidth()"),
    saveListWidth: (width?: number): void => {
      evaluate(`saveListWidth(${width === undefined ? "undefined" : String(width)})`)
    },
  }
}

describe("listWidthRange", () => {
  it("覚えた幅が無ければ、ビューポートの 24% を 280〜400px に収めた幅にする", () => {
    const { listWidthRange } = load()

    expect(listWidthRange(1680)).toMatchObject({ now: 400 })
    expect(listWidthRange(1280)).toMatchObject({ now: 307 })
  })

  it("下限は 240px、上限は選んだ部屋の iframe が 760px を割らない幅（ビューポート 1680 で、舞台の余白 10px ずつと部屋の枠を引いて 897px）", () => {
    const { listWidthRange } = load()

    expect(listWidthRange(1680, 100)).toEqual({ now: 240, min: 240, max: 897 })
    expect(listWidthRange(1680, 2000)).toEqual({ now: 897, min: 240, max: 897 })
    expect(listWidthRange(1680, 512.4)).toEqual({ now: 512, min: 240, max: 897 })
  })

  it("部屋に 761px を残せない狭いビューポートでは、既定の幅も覚えた幅も下限の 240px まで詰める", () => {
    const { listWidthRange } = load()

    expect(listWidthRange(1000)).toEqual({ now: 240, min: 240, max: 240 })
    expect(listWidthRange(1000, 500)).toEqual({ now: 240, min: 240, max: 240 })
  })
})

describe("readSavedListWidth・saveListWidth", () => {
  it("覚えた幅を px の数で写し、読み戻す", () => {
    const { storage, readSavedListWidth, saveListWidth } = load()

    saveListWidth(312)

    expect(storage[WIDTH_KEY]).toBe("312")
    expect(readSavedListWidth()).toBe(312)
  })

  it("幅を忘れると鍵を消し、既定の幅に戻る", () => {
    const { storage, readSavedListWidth, saveListWidth } = load({ [WIDTH_KEY]: "312" })

    saveListWidth(undefined)

    expect(WIDTH_KEY in storage).toBe(false)
    expect(readSavedListWidth()).toBeUndefined()
  })

  it("数でない・0 以下の写しは読まない", () => {
    expect(load({ [WIDTH_KEY]: "wide" }).readSavedListWidth()).toBeUndefined()
    expect(load({ [WIDTH_KEY]: "0" }).readSavedListWidth()).toBeUndefined()
  })

  it("ストレージが使えなくても投げない", () => {
    const { readSavedListWidth, saveListWidth } = load({}, true)

    expect(readSavedListWidth()).toBeUndefined()
    expect(() => {
      saveListWidth(312)
    }).not.toThrow()
  })
})
