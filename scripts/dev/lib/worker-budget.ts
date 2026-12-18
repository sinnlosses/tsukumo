// 検証の単体と E2E のフェーズに配る worker の数を決める。
// 予算は、単体と E2E の worker の合計（設定の `maxWorkers: "40%"` を2つ並べた数）。
// 重いフェーズは作業ツリーをまたいで1本ずつ走るので（`verificationLockDirectory`）、予算はほかの検証と分け合わない。

const STAGE_COUNT = 2
const SHARE_OF_CORES = 0.4

/** 検証全体の worker の予算。`override` が正の整数なら、それを使う。 */
export function workerBudget(cores: number, override?: string): number {
  const given = Number(override)
  if (override !== undefined && Number.isInteger(given) && given > 0) {
    return given
  }
  return STAGE_COUNT * Math.max(1, Math.round(cores * SHARE_OF_CORES))
}

/** 単体と E2E のフェーズそれぞれに配る worker の数（最小 1）。 */
export function workersPerStage(budget: number): number {
  return Math.max(1, Math.floor(budget / STAGE_COUNT))
}
