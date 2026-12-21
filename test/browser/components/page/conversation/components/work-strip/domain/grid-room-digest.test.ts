import { describe, expect, it } from "vitest"

import { gridRoomDigestOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/grid-room-digest.ts"
import type { CharacterInfo } from "../../../../../../../../src/shared/character-pack/character.ts"
import { characterInfo } from "../../../../../../../fixture/character.ts"

function accentOf(character: CharacterInfo, chatMode: boolean): string | undefined {
  return gridRoomDigestOf({
    strip: { kind: "none" },
    segments: [],
    position: { kind: "none" },
    character,
    chatMode,
    roomOrigin: "http://127.0.0.1:7402",
  }).accent
}

describe("gridRoomDigestOf の差し色", () => {
  it("部屋の画面と同じ差し色（雑談中は雑談の差し色）を渡す", () => {
    const character = characterInfo({ accent: "#6fe3cd", chatAccent: "#eaa77a" })

    expect(accentOf(character, false)).toBe("#6fe3cd")
    expect(accentOf(character, true)).toBe("#eaa77a")
  })

  it("差し色の無いパックと、#rrggbb の形でない差し色は渡さない", () => {
    expect(accentOf(characterInfo(), false)).toBeUndefined()
    expect(accentOf(characterInfo({ accent: "pink" }), false)).toBeUndefined()
  })
})
