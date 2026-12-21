import { describe, expect, it } from "vitest"

import { readHubKey } from "../../../../../../src/browser/components/page/hub/domain/hub-key.ts"
import { OPTION_DOUBLE_TAP_MS } from "../../../../../../src/browser/lib/grid-key.ts"

type KeyEvent = Parameters<typeof readHubKey>[1]

function key(code: string, modifiers: Partial<KeyEvent> = {}): KeyEvent {
  return {
    code,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    isComposing: false,
    repeat: false,
    ...modifiers,
  }
}

const CTRL_OPTION = { ctrlKey: true, altKey: true }

describe("readHubKey", () => {
  it.each([
    ["⌃⌥1", key("Digit1", CTRL_OPTION), { kind: "digit", digit: 1 }],
    ["⌃⌥0", key("Digit0", CTRL_OPTION), { kind: "digit", digit: 0 }],
    ["テンキーの ⌃⌥5", key("Numpad5", CTRL_OPTION), { kind: "digit", digit: 5 }],
    ["⌃⌥A", key("KeyA", CTRL_OPTION), { kind: "jump-awaiting" }],
  ] as const)("%s はどの表示でも読む", (_, event, expected) => {
    for (const view of ["grid", "list", "full"] as const) {
      expect(readHubKey({}, event, 0, view).input).toEqual(expected)
    }
  })

  it("修飾キーなしの 1〜9 は格子のあいだだけ読む", () => {
    expect(readHubKey({}, key("Digit3"), 0, "grid").input).toEqual({ kind: "digit", digit: 3 })
    expect(readHubKey({}, key("Digit3"), 0, "list").input).toBe("none")
    expect(readHubKey({}, key("Digit3"), 0, "full").input).toBe("none")
    expect(readHubKey({}, key("Digit3"), 0, "no-room").input).toBe("none")
  })

  it.each([
    ["修飾キーなしの 0", key("Digit0")],
    ["⇧ つきの数字", key("Digit1", { shiftKey: true })],
    ["⌘ つきの数字", key("Digit1", { metaKey: true })],
    ["⌃ だけの数字", key("Digit1", { ctrlKey: true })],
    ["変換中の数字", key("Digit1", { isComposing: true })],
    ["⌃⌥⇧A", key("KeyA", { ...CTRL_OPTION, shiftKey: true })],
    ["英字", key("KeyB")],
  ])("格子のあいだでも%sは読まない", (_, event) => {
    expect(readHubKey({}, event, 0, "grid").input).toBe("none")
  })

  it("⌥ を間を置かず2度押すと表示を行き来する", () => {
    const first = readHubKey({}, key("AltLeft", { altKey: true }), 1000, "grid")
    const second = readHubKey(
      first.tap,
      key("AltRight", { altKey: true }),
      1000 + OPTION_DOUBLE_TAP_MS,
      "list",
    )

    expect(first.input).toBe("none")
    expect(second.input).toEqual({ kind: "page-toggle" })
    expect(second.tap).toEqual({})
  })

  it("⌥ の間が空く・あいだに別のキーを打つと2度押しにしない", () => {
    const first = readHubKey({}, key("AltLeft", { altKey: true }), 1000, "grid")

    expect(
      readHubKey(first.tap, key("AltLeft", { altKey: true }), 1001 + OPTION_DOUBLE_TAP_MS, "grid")
        .input,
    ).toBe("none")
    const between = readHubKey(first.tap, key("KeyB", { altKey: true }), 1100, "grid")
    expect(readHubKey(between.tap, key("AltLeft", { altKey: true }), 1200, "grid").input).toBe(
      "none",
    )
  })
})
