import { describe, expect, it } from "vitest"

import {
  partiallyAppearingPlanned,
  promotePlannedIdentifiers,
} from "../../../scripts/document/glossary-status.ts"

const CORPUS = "export function liveSpeech() {}\nexport const PendingJump = 1"

describe("promotePlannedIdentifiers", () => {
  it("識別子がすべて src/ に当たる予定の項目を、確定へ上げる", () => {
    const text = "- **英語識別子（予定）**: `liveSpeech`（印）\n- **定義**: x\n"

    expect(promotePlannedIdentifiers(text, CORPUS)).toBe(
      "- **英語識別子**: `liveSpeech`（印）\n- **定義**: x\n",
    )
  })

  it("続きの行に書いた識別子も数える", () => {
    const text = "- **英語識別子（予定）**: `liveSpeech`\n  と `PendingJump`\n"

    expect(promotePlannedIdentifiers(text, CORPUS)).toContain("- **英語識別子**:")
  })

  it.each([
    ["一部しか当たらない", "- **英語識別子（予定）**: `liveSpeech`・`NoSuchName`\n"],
    ["どれも当たらない", "- **英語識別子（予定）**: `NoSuchName`\n"],
    ["識別子がない", "- **英語識別子（予定）**: なし\n"],
    ["小文字だけの1語", "- **英語識別子（予定）**: `view`\n"],
  ])("触らない: %s", (_name, text) => {
    expect(promotePlannedIdentifiers(text, `${CORPUS}\nview`)).toBe(text)
  })
})

describe("partiallyAppearingPlanned", () => {
  it("一部だけ当たる項目の見出しを返し、全部当たる・どれも当たらない項目は返さない", () => {
    const partial = "- **英語識別子（予定）**: `liveSpeech`・`NoSuchName`"
    const text = [
      partial,
      "- **英語識別子（予定）**: `liveSpeech`・`PendingJump`",
      "- **英語識別子（予定）**: `NoSuchName`",
    ].join("\n")

    expect(partiallyAppearingPlanned(text, CORPUS)).toEqual([partial])
  })
})
