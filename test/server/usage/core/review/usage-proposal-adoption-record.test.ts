import { describe, expect, it } from "vitest"

import { buildUsageProposalAdoption } from "../../../../../src/server/usage/core/review/usage-proposal-adoption-record.ts"
import type { UsageProposal } from "../../../../../src/shared/usage/usage-proposal.ts"
import { FICTIONAL_PROPOSAL_DETAIL } from "../../../../fixture/usage-proposal.ts"

const ADOPTED_AT = 1_767_323_045_000

const proposal = {
  ...FICTIONAL_PROPOSAL_DETAIL,
  kind: "tool-result",
  target: "ExampleTool",
  impact: "medium",
  title: "架空の見出し",
  basis: "架空の根拠",
  action: "架空のやること",
  followUp: "delegate",
  metricValue: 1200,
} as const satisfies UsageProposal

describe("buildUsageProposalAdoption", () => {
  it("識別子・検証指標の名前と単位・値・日数・時刻・口を写す", () => {
    expect(buildUsageProposalAdoption(proposal, 7, ADOPTED_AT)).toEqual({
      kind: "tool-result",
      target: "ExampleTool",
      metric: { label: "そのツールの結果のバイト数の合計", unit: "バイト" },
      value: 1200,
      days: 7,
      adoptedAt: ADOPTED_AT,
      via: "delegate",
    })
  })

  it("提案の文の欄は控えに1つも入らない", () => {
    const adoption = buildUsageProposalAdoption(proposal, 7, ADOPTED_AT)
    const text = JSON.stringify(adoption)

    for (const sentence of [proposal.title, proposal.basis, proposal.action, proposal.loss]) {
      expect(text).not.toContain(sentence)
    }
  })

  it("検証指標の値が無い提案は控えにしない", () => {
    const { metricValue: _omitted, ...withoutMetric } = proposal

    expect(buildUsageProposalAdoption(withoutMetric, 7, ADOPTED_AT)).toBeUndefined()
  })
})
