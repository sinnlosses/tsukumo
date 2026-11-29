// 採用の控え1件の形と組み立て。
// 控えはホームに残るので、提案の文の欄（見出し・根拠・やること・変えるもの・失うもの・出典）は型に欄を作らない。
// 入るのは識別子・検証指標の名前と単位・数・時刻・口だけ。

import {
  USAGE_PROPOSAL_KIND_METRICS,
  type UsageProposal,
  type UsageProposalFollowUp,
  type UsageProposalKind,
  type UsageProposalMetric,
} from "../../../../shared/usage/usage-proposal.ts"

/**
 * 採用の控え1件。`value` は採用した時点の検証指標の値、`days` はその値を測った期間の日数。
 * `adoptedAt` はエポックからのミリ秒。
 */
export type UsageProposalAdoption = {
  readonly kind: UsageProposalKind
  readonly target: string
  readonly metric: UsageProposalMetric
  readonly value: number
  readonly days: number
  readonly adoptedAt: number
  readonly via: UsageProposalFollowUp
}

/** 提案を採用の控え1件にする。検証指標の値が無い提案は比べる相手が無いので undefined。 */
export function buildUsageProposalAdoption(
  proposal: UsageProposal,
  days: number,
  adoptedAt: number,
): UsageProposalAdoption | undefined {
  if (proposal.metricValue === undefined) {
    return undefined
  }
  return {
    kind: proposal.kind,
    target: proposal.target,
    metric: USAGE_PROPOSAL_KIND_METRICS[proposal.kind],
    value: proposal.metricValue,
    days,
    adoptedAt,
    via: proposal.followUp,
  }
}
