// 画面のコマンドが識別子で指した提案を、状態に載っている見直しの結果から引く。

import type { UsageProposalKeyInput } from "../../../../shared/contract/usage-review.ts"
import type { SessionState } from "../../../../shared/session/session-state.ts"
import { type UsageProposal, usageProposalKey } from "../../../../shared/usage/usage-proposal.ts"

/** 引いた提案と、その提案が載っていた結果の期間の日数（採用の控えに写す）。 */
export type FoundUsageProposal = {
  readonly proposal: UsageProposal
  readonly days: number
}

/** いまの結果、無ければ前回の結果から、識別子が同じ提案を引く。 */
export function findUsageProposalWithDays(
  state: Pick<SessionState, "usageReview" | "previousUsageReview">,
  input: UsageProposalKeyInput,
): FoundUsageProposal | undefined {
  const key = usageProposalKey(input)
  const candidates = [
    ...(state.usageReview.kind === "result" ? [state.usageReview.findings] : []),
    ...(state.previousUsageReview.kind === "found" ? [state.previousUsageReview.findings] : []),
  ]
  const found = candidates.flatMap((findings) =>
    findings.proposals
      .filter((proposal) => usageProposalKey(proposal) === key)
      .map((proposal) => ({ proposal, days: findings.days })),
  )
  return found[0]
}
