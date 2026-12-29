import { describe, expect, it } from "vitest"

import { REPORT_NOTATION_PROMPT } from "../../../../../src/server/report/core/prompt/report-notation.ts"
import { LEAD_PART_USES } from "../../../../../src/server/report/core/prompt/report-tool.ts"
import {
  SLIDES_A2UI_COMPONENTS_DESCRIPTION,
  SLIDES_REPORT_NOTATION_PROMPT,
  SLIDES_REPORT_TOOL_DESCRIPTION,
  slideVisualDescription,
} from "../../../../../src/server/report/core/prompt/slide-prompt.ts"

// 本文の組み方 `slides` の書き手への文面（ADR 0159 論点2・5）。

describe("SLIDES_REPORT_NOTATION_PROMPT", () => {
  it("REPORT_NOTATION_PROMPT と原則の1行だけ違い、その行が Section からスライドの行に替わる", () => {
    const sections = REPORT_NOTATION_PROMPT.split("\n")
    const slides = SLIDES_REPORT_NOTATION_PROMPT.split("\n")
    const changed = sections.flatMap((line, index) =>
      line === slides[index] ? [] : [{ before: line, after: slides[index] ?? "" }],
    )

    expect(slides).toHaveLength(sections.length)
    expect(changed).toHaveLength(1)
    expect(changed[0]?.before).toContain("`Section`")
    expect(changed[0]?.after).toContain("`Slide`")
    expect(SLIDES_REPORT_NOTATION_PROMPT).not.toContain("`Section`")
  })
})

describe("slideVisualDescription", () => {
  it("図の既定ごとに文が違い、どちらも主役の部品の使いどころの句を全部含む", () => {
    const chart = slideVisualDescription("chart")
    const text = slideVisualDescription("text")

    expect(chart).not.toBe(text)
    for (const use of Object.values(LEAD_PART_USES)) {
      expect(chart).toContain(use)
      expect(text).toContain(use)
    }
  })

  it("主役を1枚目のスライドの visual の語で言い、Report の figure とセクションを名指さない", () => {
    for (const description of [slideVisualDescription("chart"), slideVisualDescription("text")]) {
      expect(description).toContain("1枚目のスライドの visual")
      expect(description).not.toMatch(/figure|Section|セクション/u)
    }
  })

  it("図を主に読む設定だけ、heat つきの表を図とみなすと言う", () => {
    expect(slideVisualDescription("chart")).toContain("heat を付けて1枚目の visual に置けば")
    expect(slideVisualDescription("text")).not.toContain("heat")
  })
})

describe("slides の report の説明", () => {
  it("道具と components の説明は Slide を名指し、Section と figure を名指さない", () => {
    for (const description of [
      SLIDES_REPORT_TOOL_DESCRIPTION,
      SLIDES_A2UI_COMPONENTS_DESCRIPTION,
    ]) {
      expect(description).toContain("Slide")
      expect(description).not.toMatch(/Section|figure/u)
    }
    expect(SLIDES_REPORT_TOOL_DESCRIPTION.length).toBeLessThan(2048)
  })
})
