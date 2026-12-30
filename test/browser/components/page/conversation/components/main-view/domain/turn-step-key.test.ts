import { describe, expect, it } from "vitest"

import {
  headingStepOf,
  neighborTurnId,
  turnStepOf,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/turn-step-key.ts"
import type { KeyStrokeEvent } from "../../../../../../../../src/browser/domain/card-key.ts"

function keyEvent(overrides: Partial<KeyStrokeEvent>): KeyStrokeEvent {
  return {
    key: "[",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    isComposing: false,
    target: undefined,
    ...overrides,
  }
}

describe("turnStepOf", () => {
  it("[ は older、] は newer、ほかのキーは読まない", () => {
    expect(turnStepOf(keyEvent({ key: "[" }))).toBe("older")
    expect(turnStepOf(keyEvent({ key: "]" }))).toBe("newer")
    expect(turnStepOf(keyEvent({ key: "a" }))).toBeUndefined()
  })

  it("修飾キー付き・変換中は読まない", () => {
    expect(turnStepOf(keyEvent({ metaKey: true }))).toBeUndefined()
    expect(turnStepOf(keyEvent({ ctrlKey: true }))).toBeUndefined()
    expect(turnStepOf(keyEvent({ altKey: true }))).toBeUndefined()
    expect(turnStepOf(keyEvent({ isComposing: true }))).toBeUndefined()
  })

  it("入力要素の中は読まない", () => {
    expect(turnStepOf(keyEvent({ target: document.createElement("textarea") }))).toBeUndefined()
    expect(turnStepOf(keyEvent({ target: document.createElement("button") }))).toBe("older")
  })
})

describe("headingStepOf", () => {
  it("{ は older、} は newer、[ ] やほかのキーは読まない", () => {
    expect(headingStepOf(keyEvent({ key: "{" }))).toBe("older")
    expect(headingStepOf(keyEvent({ key: "}" }))).toBe("newer")
    expect(headingStepOf(keyEvent({ key: "[" }))).toBeUndefined()
    expect(headingStepOf(keyEvent({ key: "a" }))).toBeUndefined()
    expect(turnStepOf(keyEvent({ key: "{" }))).toBeUndefined()
  })

  it("turnStepOf と同じく、修飾キー付きと入力要素の中は読まない", () => {
    expect(headingStepOf(keyEvent({ key: "{", metaKey: true }))).toBeUndefined()
    const target = document.createElement("textarea")
    expect(headingStepOf(keyEvent({ key: "{", target }))).toBeUndefined()
  })
})

describe("neighborTurnId", () => {
  it("古い順の並びで前後を返し、端では undefined", () => {
    expect(neighborTurnId([4, 7, 9], 7, "older")).toBe(4)
    expect(neighborTurnId([4, 7, 9], 7, "newer")).toBe(9)
    expect(neighborTurnId([4, 7, 9], 4, "older")).toBeUndefined()
    expect(neighborTurnId([4, 7, 9], 9, "newer")).toBeUndefined()
    expect(neighborTurnId([4, 7, 9], 5, "newer")).toBeUndefined()
  })
})
