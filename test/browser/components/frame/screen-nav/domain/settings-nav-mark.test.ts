import { describe, expect, it } from "vitest"

import {
  navMarkOf,
  othersMarkOf,
  type NavMark,
} from "../../../../../../src/browser/components/frame/screen-nav/domain/settings-nav-mark.ts"

describe("navMarkOf", () => {
  const resets = { look: { count: 3 }, workflow: { count: 3 } }

  it("未保存の点はワークフローの面だけに付く", () => {
    expect(navMarkOf({ key: "workflow", foot: "own" }, 2, {}).unsaved).toBe(true)
    expect(navMarkOf({ key: "look", foot: "reset" }, 2, {}).unsaved).toBe(false)
    expect(navMarkOf({ key: "workflow", foot: "own" }, 0, {}).unsaved).toBe(false)
  })

  it("件数は既定に戻す面だけが数える", () => {
    expect(navMarkOf({ key: "look", foot: "reset" }, 0, resets).changedCount).toBe(3)
    expect(navMarkOf({ key: "workflow", foot: "own" }, 0, resets).changedCount).toBe(0)
  })
})

describe("othersMarkOf", () => {
  it("選んでいないページの未保存は論理和、件数は合計", () => {
    const marks = new Map<string, NavMark>([
      ["look", { unsaved: false, changedCount: 2 }],
      ["reveal", { unsaved: false, changedCount: 1 }],
      ["workflow", { unsaved: true, changedCount: 0 }],
    ])
    expect(othersMarkOf(marks, "look")).toEqual({ unsaved: true, changedCount: 1 })
    expect(othersMarkOf(marks, "workflow")).toEqual({ unsaved: false, changedCount: 3 })
  })
})
