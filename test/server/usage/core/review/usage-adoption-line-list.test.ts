import { describe, expect, it } from "vitest"

import { usageAdoptionLines } from "../../../../../src/server/usage/core/review/usage-adoption-line-list.ts"
import type { UsageProposalAdoption } from "../../../../../src/server/usage/core/review/usage-proposal-adoption-record.ts"

const ADOPTION = {
  kind: "session-length",
  target: "",
  metric: { label: "架空の検証指標", unit: "%" },
  value: 12.5,
  days: 7,
  adoptedAt: 1_767_323_045_000,
  via: "self",
} as const satisfies UsageProposalAdoption

describe("usageAdoptionLines", () => {
  it("控えが無ければ行を出さない", () => {
    expect(usageAdoptionLines([])).toEqual([])
  })

  it("断り書きの1行のあと、識別子・検証指標の名前と単位・日数を控えごとに1行で並べる", () => {
    const lines = usageAdoptionLines([
      ADOPTION,
      { ...ADOPTION, kind: "model-choice", target: "sonnet", days: 14 },
    ])

    expect(lines).toEqual([
      "採用した提案（種類:対象）。前後を測って usage_review_result の effects に入れ、同じ提案は proposals に入れない:",
      "- session-length:（架空の検証指標〔%〕・採用時の期間 7 日）",
      "- model-choice:sonnet（架空の検証指標〔%〕・採用時の期間 14 日）",
    ])
  })

  it("採用時の値と時刻は行に出さない", () => {
    const text = usageAdoptionLines([ADOPTION]).join("\n")

    expect(text).not.toContain("12.5")
    expect(text).not.toContain(String(ADOPTION.adoptedAt))
  })
})
