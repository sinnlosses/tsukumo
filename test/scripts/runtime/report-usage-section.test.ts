import { describe, expect, it } from "vitest"

import {
  howToVerifySection,
  imageOversightSection,
} from "../../../scripts/runtime/report-usage-section.ts"

describe("画像の見落としの集計", () => {
  const rows = [
    { forTask: true, readImageWithoutImageBlock: true },
    { forTask: false, readImageWithoutImageBlock: false },
    { forTask: false, readImageWithoutImageBlock: false },
  ]

  it("全レポートと task の最終レポートの割合を出す", () => {
    const section = imageOversightSection(rows)

    expect(section).toMatch(/全レポート\s+見落とし\s+1\s+3件のうち\s+33\.3%/)
    expect(section).toMatch(/task の最終レポート\s+見落とし\s+1\s+1件のうち\s+100\.0%/)
  })

  it("行が無ければ1行だけ返す", () => {
    expect(imageOversightSection([])).toBe(
      "画像を読んだのに image が無いレポート: 記録した行が無い",
    )
  })
})

describe("確かめ方のある割合の集計", () => {
  const rows = [
    { forTask: true, hasUnverifiedCheck: true, hasHowToVerify: true },
    { forTask: false, hasUnverifiedCheck: true, hasHowToVerify: false },
    { forTask: false, hasUnverifiedCheck: false, hasHowToVerify: false },
  ]

  it("unverified のある行を分母にする", () => {
    const section = howToVerifySection(rows)

    expect(section).toContain("（3件のうち unverified のある2件が分母。")
    expect(section).toMatch(/全レポート\s+確かめ方あり\s+1\s+2件のうち\s+50\.0%/)
    expect(section).toMatch(/task の最終レポート\s+確かめ方あり\s+1\s+1件のうち\s+100\.0%/)
  })

  it("unverified のある行が無ければ1行だけ返す", () => {
    expect(howToVerifySection([])).toBe(
      "unverified のあるレポートのうち確かめ方のある割合: 記録した行が無い",
    )
  })
})
