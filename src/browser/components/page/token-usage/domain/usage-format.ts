// トークン消費の画面に出す期間の合計。
//
// 数のほかは扱わない。
// ここに来るのはトークン数とモデルの名前だけで、会話の文面は集計にそもそも入っていない（`TokenUsageSummary`）。
// `costUsd`（USD建てのコスト）は画面に出さないので、ここでは書き方を持たない。

import type {
  ModelUsageTotal,
  TokenUsageTotals,
} from "../../../../../shared/usage/token-usage-summary.ts"

/** 合計する対象が無いときの値。 */
const EMPTY_TOTALS = {
  inputTokens: 0,
  outputTokens: 0,
  thinkingTokens: 0,
  cacheReadInputTokens: 0,
  cacheCreationInputTokens: 0,
  costUsd: 0,
} satisfies TokenUsageTotals

/** 期間の合計。モデル別の並びを足し合わせる。 */
export function totalUsage(byModel: readonly ModelUsageTotal[]): TokenUsageTotals {
  return byModel.reduce(
    (total, entry) => ({
      inputTokens: total.inputTokens + entry.totals.inputTokens,
      outputTokens: total.outputTokens + entry.totals.outputTokens,
      thinkingTokens: total.thinkingTokens + entry.totals.thinkingTokens,
      cacheReadInputTokens: total.cacheReadInputTokens + entry.totals.cacheReadInputTokens,
      cacheCreationInputTokens:
        total.cacheCreationInputTokens + entry.totals.cacheCreationInputTokens,
      costUsd: total.costUsd + entry.totals.costUsd,
    }),
    EMPTY_TOTALS,
  )
}
