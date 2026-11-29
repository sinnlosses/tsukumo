import { describe, expect, it } from "vitest"

import { findUsageProposalWithDays } from "../../../../../src/server/usage/core/review/usage-proposal-find.ts"
import type { UsageProposal } from "../../../../../src/shared/usage/usage-proposal.ts"
import type { UsageReviewFindings } from "../../../../../src/shared/usage/usage-review.ts"
import {
  EMPTY_FINDINGS_EXTRAS,
  FICTIONAL_PROPOSAL_DETAIL,
} from "../../../../fixture/usage-proposal.ts"

function proposal(title: string): UsageProposal {
  return {
    ...FICTIONAL_PROPOSAL_DETAIL,
    kind: "session-length",
    target: "",
    impact: "small",
    title,
    basis: "架空の根拠",
    action: "架空のやること",
    followUp: "self",
  }
}

function findings(days: number, proposals: readonly UsageProposal[]): UsageReviewFindings {
  return { days, headline: "架空の一言", proposals, ...EMPTY_FINDINGS_EXTRAS }
}

const KEY = { kind: "session-length", target: "" } as const

describe("findUsageProposalWithDays", () => {
  it("いまの結果と前回の結果の両方にあれば、いまの結果の提案と日数を返す", () => {
    const current = proposal("いまの見出し")
    const state = {
      usageReview: { kind: "result", reviewedAt: 2, findings: findings(7, [current]) },
      previousUsageReview: {
        kind: "found",
        reviewedAt: 1,
        findings: findings(14, [proposal("前回の見出し")]),
      },
    } as const

    expect(findUsageProposalWithDays(state, KEY)).toEqual({ proposal: current, days: 7 })
  })

  it("いまの結果に無ければ、前回の結果の提案と日数を返す", () => {
    const previous = proposal("前回の見出し")
    const state = {
      usageReview: { kind: "idle" },
      previousUsageReview: { kind: "found", reviewedAt: 1, findings: findings(14, [previous]) },
    } as const

    expect(findUsageProposalWithDays(state, KEY)).toEqual({ proposal: previous, days: 14 })
  })

  it("どちらにも無ければ undefined", () => {
    const state = {
      usageReview: { kind: "result", reviewedAt: 2, findings: findings(7, []) },
      previousUsageReview: { kind: "none" },
    } as const

    expect(findUsageProposalWithDays(state, KEY)).toBeUndefined()
  })
})
