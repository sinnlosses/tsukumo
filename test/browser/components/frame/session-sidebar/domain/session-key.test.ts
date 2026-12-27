import { describe, expect, it } from "vitest"

import {
  type SessionKeyEvent,
  sessionKeyTargetOf,
} from "../../../../../../src/browser/components/frame/session-sidebar/domain/session-key.ts"
import { fakeSessionOverview } from "../../../../../fixture/session-overview.ts"

function press(code: string, modifiers: Partial<SessionKeyEvent> = {}): SessionKeyEvent {
  return {
    code,
    metaKey: false,
    ctrlKey: true,
    altKey: true,
    shiftKey: false,
    isComposing: false,
    ...modifiers,
  }
}

const OVERVIEWS = [fakeSessionOverview(1), fakeSessionOverview(9)]

describe("sessionKeyTargetOf", () => {
  it("⌃⌥ と数字は、上段でもテンキーでもその番号の件の入力欄", () => {
    expect(sessionKeyTargetOf(press("Digit1"), OVERVIEWS)).toEqual({ slot: 1, arrival: "composer" })
    expect(sessionKeyTargetOf(press("Numpad9"), OVERVIEWS)).toEqual({
      slot: 9,
      arrival: "composer",
    })
    expect(sessionKeyTargetOf(press("Digit2"), OVERVIEWS)).toBe("none")
  })

  it("⌃⌥A は答え待ちが無ければ行き先が無い", () => {
    expect(sessionKeyTargetOf(press("KeyA"), OVERVIEWS)).toBe("none")
  })

  it("⌃ だけ・⌥ だけ・⌘ や ⇧ を足した押し方・変換中は読まない", () => {
    for (const modifiers of [
      { altKey: false },
      { ctrlKey: false },
      { metaKey: true },
      { shiftKey: true },
      { isComposing: true },
    ]) {
      expect(sessionKeyTargetOf(press("Digit1", modifiers), OVERVIEWS)).toBe("none")
    }
  })

  it("数字でも ⌃⌥A でもないキーは読まない", () => {
    expect(sessionKeyTargetOf(press("KeyB"), OVERVIEWS)).toBe("none")
    expect(sessionKeyTargetOf(press("Escape"), OVERVIEWS)).toBe("none")
  })
})
