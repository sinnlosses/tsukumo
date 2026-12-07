import { describe, expect, it } from "vitest"

import { flowFitsRow } from "../../../../../src/browser/features/report/domain/report-list-markdown.ts"

const NO_DETAIL = { done: false, source: "", branch: "", branchTone: "warn" } as const

function step(label: string, text: string, detail: { source?: string; branch?: string } = {}) {
  return { ...NO_DETAIL, label, text, ...detail }
}

describe("flowFitsRow", () => {
  it("5フェーズ以下で、名前込みで各フェーズが50字以内なら横の列に並べる", () => {
    expect(flowFitsRow([step("架空のフェーズ", "架空の中"), step("", "あ".repeat(50))])).toBe(true)
    expect(flowFitsRow(Array.from({ length: 5 }, () => step("", "短い")))).toBe(true)
  })

  it.each([
    ["6フェーズ", Array.from({ length: 6 }, () => step("", "短い"))],
    ["51字のフェーズ", [step("", "短い"), step("", "あ".repeat(51))]],
    ["名前込みで51字になるフェーズ", [step("", "短い"), step("あ".repeat(10), "い".repeat(41))]],
    ["出どころのあるフェーズ", [step("", "短い", { source: "`src/a.ts`" }), step("", "短い")]],
    ["分岐のあるフェーズ", [step("", "短い", { branch: "通る" }), step("", "短い")]],
  ])("%s を含む流れは縦のまま", (_, items) => {
    expect(flowFitsRow(items)).toBe(false)
  })
})
