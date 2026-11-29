// 提案のフィクスチャのうち、テストが見ない欄の架空の値。
// 各テストは種類・対象・見出しなど見る欄だけを書き、残りをここから広げる。

import type { UsageProposal } from "../../src/shared/usage/usage-proposal.ts"

export const FICTIONAL_PROPOSAL_DETAIL = {
  category: "setting",
  change: "exampleSetting",
  estimate: {
    kind: "estimated",
    tokens: 1000,
    sharePct: 1.5,
    sharePctByPrice: 0.5,
    bound: "estimate",
    confidence: "medium",
  },
  loss: "架空の失うもの",
  evidence: { count: 3, unit: "session", days: 7 },
  source: { kind: "measured", value: "summarize_usage.py" },
  metricValue: 2,
} as const satisfies Pick<
  UsageProposal,
  "category" | "change" | "estimate" | "loss" | "evidence" | "source" | "metricValue"
>

/** 結果の、テストが見ない欄（単発の大口と効果）。 */
export const EMPTY_FINDINGS_EXTRAS = { bursts: [], effects: [] } as const
