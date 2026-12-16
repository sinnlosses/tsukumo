import { describe, expect, it } from "vitest"

import { userSessionTitle } from "../../../src/shared/session/session-choice.ts"

const FAMILY = ["👨", "👩", "👧", "👦"].join(String.fromCodePoint(0x200d))

describe("userSessionTitle", () => {
  it("家族の絵文字4つ（28コードポイント）と国旗13個は書記素で24以内なので通る", () => {
    expect(userSessionTitle(FAMILY.repeat(4)).kind).toBe("valid")
    expect(userSessionTitle("🇯🇵".repeat(13)).kind).toBe("valid")
  })

  it("25書記素の題は断る", () => {
    expect(userSessionTitle(FAMILY.repeat(25)).kind).toBe("invalid")
    expect(userSessionTitle("a".repeat(25)).kind).toBe("invalid")
  })
})
