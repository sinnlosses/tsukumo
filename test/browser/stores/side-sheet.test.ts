import { afterEach, describe, expect, it } from "vitest"

import { useSideSheet } from "../../../src/browser/stores/side-sheet.ts"

afterEach(() => {
  useSideSheet.setState(useSideSheet.getInitialState(), true)
})

function store(): ReturnType<typeof useSideSheet.getState> {
  return useSideSheet.getState()
}

describe("useSideSheet", () => {
  it("toggle は閉じていれば開き、開いている同じタスクなら閉じ、ほかのタスクならそちらへ移る", () => {
    store().toggle("X-001")
    expect(store().sheet).toEqual({ kind: "task", id: "X-001" })

    store().toggle("X-002")
    expect(store().sheet).toEqual({ kind: "task", id: "X-002" })

    store().toggle("X-002")
    expect(store().sheet).toEqual({ kind: "closed" })
  })

  it("step は order の隣へ移り、端では止まる", () => {
    store().setOrder("task", ["X-001", "X-002", "X-003"])
    store().open("X-002")

    store().step(1)
    expect(store().sheet).toEqual({ kind: "task", id: "X-003" })
    store().step(1)
    expect(store().sheet).toEqual({ kind: "task", id: "X-003" })
    store().step(-1)
    store().step(-1)
    store().step(-1)
    expect(store().sheet).toEqual({ kind: "task", id: "X-001" })
  })

  it("memory の並びを書いても、task の面の step は task の並びだけを読む", () => {
    store().setOrder("task", ["X-001", "X-002"])
    store().setOrder("memory", ["X-002", "X-009"])
    store().open("X-002")

    store().step(1)
    expect(store().sheet).toEqual({ kind: "task", id: "X-002" })
    store().step(-1)
    expect(store().sheet).toEqual({ kind: "task", id: "X-001" })
  })

  it("jump は直前のタスクを previousId に持ち、back で戻る。どちらも focusSignal を増やす", () => {
    store().open("X-001")

    store().jump("X-005")
    expect(store().sheet).toEqual({ kind: "task", id: "X-005", previousId: "X-001" })
    expect(store().focusSignal).toBe(1)

    store().back()
    expect(store().sheet).toEqual({ kind: "task", id: "X-001" })
    expect(store().focusSignal).toBe(2)
  })

  it("記憶の面は memory の並びで step し、jump は直前の記憶を戻る先に持ち、back で戻る", () => {
    store().setOrder("task", ["b.md", "z.md"])
    store().setOrder("memory", ["a.md", "b.md", "c.md"])
    store().openMemory("b.md")

    store().step(1)
    expect(store().sheet).toEqual({ kind: "memory", fileName: "c.md" })
    store().jump("a.md")
    expect(store().sheet).toEqual({ kind: "memory", fileName: "a.md", previousFileName: "c.md" })
    store().back()
    expect(store().sheet).toEqual({ kind: "memory", fileName: "c.md" })
  })

  it("記憶を開くとタスクの面は閉じ、同じ記憶をもう一度 toggleMemory すると閉じる", () => {
    store().open("X-001")

    store().toggleMemory("a.md")
    expect(store().sheet).toEqual({ kind: "memory", fileName: "a.md" })
    store().toggleMemory("a.md")
    expect(store().sheet).toEqual({ kind: "closed" })
  })

  it.each([
    ["open", () => store().open("X-003")],
    ["step", () => store().step(1)],
    ["close", () => store().close()],
  ])("%s は previousId を捨てる", (_, act) => {
    store().setOrder("task", ["X-001", "X-005", "X-003"])
    store().open("X-001")
    store().jump("X-005")

    act()

    const { sheet } = store()
    expect(sheet.kind === "task" ? sheet.previousId : undefined).toBeUndefined()
  })
})
