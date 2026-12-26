import { describe, expect, it } from "vitest"

import { gridRoomDigestOf } from "../../../../../../../../src/browser/components/page/conversation/components/work-strip/domain/grid-room-digest.ts"
import type { CharacterInfo } from "../../../../../../../../src/shared/character-pack/character.ts"
import type { WorkStripOverview } from "../../../../../../../../src/shared/session/work-strip-overview.ts"
import { characterInfo } from "../../../../../../../fixture/character.ts"

function accentOf(character: CharacterInfo, chatMode: boolean): string | undefined {
  return gridRoomDigestOf({
    overview: { kind: "hidden" },
    elapsedLabel: "",
    character,
    chatMode,
    roomOrigin: "http://127.0.0.1:7402",
  }).accent
}

describe("gridRoomDigestOf の様子", () => {
  const SHOWN = {
    kind: "shown",
    result: "working",
    status: {
      mark: "dot",
      heading: "架空の見出し",
      shortHeading: "架空",
      statement: "",
      statementTone: "quiet",
    },
    segments: [
      {
        key: "k",
        state: "current",
        label: "架空の区間",
        phases: [],
        spanName: "",
        parallelLabel: "",
      },
    ],
    position: { kind: "shown", text: "1/2" },
    estimate: { kind: "shown", low: 1, high: 2 },
    elapsed: { word: "経過", origin: { kind: "idle" } },
  } as const satisfies WorkStripOverview

  it("概況から見出し・区間・位置・目安を、帯の経過の字と合わせて組む", () => {
    const digest = gridRoomDigestOf({
      overview: SHOWN,
      elapsedLabel: "経過 3秒",
      character: characterInfo(),
      chatMode: false,
      roomOrigin: "http://127.0.0.1:7402",
    })

    expect(digest.progress).toMatchObject({
      kind: "shown",
      segments: ["current"],
      position: "1/2",
      estimate: "あと1〜2分",
      headLabel: "架空の見出し",
      elapsed: "経過 3秒",
    })
  })

  it("雑談中と帯の無い概況は進み具合を出さない", () => {
    const base = { elapsedLabel: "", character: characterInfo(), roomOrigin: "http://x" }

    expect(gridRoomDigestOf({ ...base, overview: SHOWN, chatMode: true }).progress).toEqual({
      kind: "none",
    })
    expect(
      gridRoomDigestOf({ ...base, overview: { kind: "hidden" }, chatMode: false }).progress,
    ).toEqual({ kind: "none" })
  })
})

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
