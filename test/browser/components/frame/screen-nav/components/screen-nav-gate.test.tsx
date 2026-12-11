import { fireEvent, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { renderScreenNav, useScreenNavHarness } from "../../../../screen-nav-harness.tsx"
import type { SentCommand } from "../../../../session-store.ts"

// 門の行き先の URL にはページの起動トークン（`?t=`）が乗るので、ドラッグでも新しいタブでも外へ渡さない
// （docs/architecture/screen-design/nav-strip.md「帯に何を置くか」）。

useScreenNavHarness()

function gate(name: string): HTMLElement {
  return screen.getByRole("link", { name: new RegExp(`^${name}`, "u") })
}

function auxClick(target: HTMLElement, button: number): boolean {
  return fireEvent(target, new MouseEvent("auxclick", { button, bubbles: true, cancelable: true }))
}

describe("ScreenNavGate", () => {
  it.each(["仕事", "トークン"])("「%s」の門はドラッグが始まらない", (name) => {
    renderScreenNav()

    expect(fireEvent.dragStart(gate(name))).toBe(false)
  })

  it.each([
    ["修飾キーなし", {}],
    ["⌘", { metaKey: true }],
    ["Ctrl", { ctrlKey: true }],
    ["Shift", { shiftKey: true }],
    ["Alt", { altKey: true }],
  ])("%s で押すと、既定の動作を止めて同じタブのままその画面へ移る", (_how, modifiers) => {
    window.location.hash = "#character?pack=fictional&turn=3"
    renderScreenNav()

    expect(fireEvent.click(gate("トークン"), modifiers)).toBe(false)
    expect(window.location.hash).toBe("#token-usage?turn=3")
  })

  it("中ボタンで押すと、既定の動作を止めてその画面へ移る", () => {
    window.location.hash = "#character"
    renderScreenNav()

    expect(auxClick(gate("トークン"), 1)).toBe(false)
    expect(window.location.hash).toBe("#token-usage")
  })

  it("右ボタンの auxclick では移らない", () => {
    window.location.hash = "#character"
    renderScreenNav()

    auxClick(gate("トークン"), 2)

    expect(window.location.hash).toBe("#character")
  })

  it("違うモードの門を ⌘ で押しても、session.setChatMode を送って同じタブのまま会話の画面へ移る", () => {
    window.location.hash = "#token-usage"
    const sent: SentCommand[] = []
    renderScreenNav({ chatMode: false }, (command) => sent.push(command))

    expect(fireEvent.click(gate("雑談"), { metaKey: true })).toBe(false)
    expect(sent).toEqual([{ procedure: "session.setChatMode", chat: true }])
    expect(window.location.hash).toBe("")
  })
})
