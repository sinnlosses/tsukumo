// トークン消費を確かめるテストが共有する、モデル1つぶんの使用量。

import type { ModelTokenUsage } from "../../src/shared/usage/token-usage.ts"

export function usage(model: string, input: number, output: number, cost: number): ModelTokenUsage {
  return {
    model,
    inputTokens: input,
    outputTokens: output,
    thinkingTokens: 0,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
    costUsd: cost,
  }
}
