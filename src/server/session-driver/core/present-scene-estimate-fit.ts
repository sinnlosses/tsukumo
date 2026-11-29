// いまの様子のうち、見積もりの当たり具合の渡す時機と文面。
// 群ごとに渡した丸めた倍率を覚え、どちらかが変わったときか群が初めて下限を越えたときだけ渡す。

/** 群1つぶんの当たり具合（件数・実際 ÷ 見込みの上限の中央値・範囲に入った件数）。 */
export type EstimateFitGroup = {
  /** 群に入った件数（窓の中で新しい順に上限まで）。 */
  readonly count: number
  /** 実際 ÷ 見込みの上限の中央値（小数1桁）。 */
  readonly ratio: number
  /** 実際が見込みの範囲（下限以上・上限以下）に入った件数。 */
  readonly inRange: number
}

/** 委譲あり・なしの当たり具合。下限に満たない群は持たない。 */
export type EstimateFit = {
  readonly delegated?: EstimateFitGroup
  readonly solo?: EstimateFitGroup
}

/** 群ごとに渡した、丸めた倍率。 */
export type EstimateFitMemory = {
  readonly delegated?: number
  readonly solo?: number
}

/** 渡す当たり具合と、次に持つ覚え。渡さないときは当たり具合を持たない。 */
export function estimateFitDelivery(
  memory: EstimateFitMemory,
  fit: EstimateFit,
): { readonly delivery?: EstimateFit; readonly memory: EstimateFitMemory } {
  const changed =
    (fit.delegated !== undefined && fit.delegated.ratio !== memory.delegated) ||
    (fit.solo !== undefined && fit.solo.ratio !== memory.solo)
  if (!changed) {
    return { memory }
  }
  return {
    delivery: fit,
    memory: {
      delegated: fit.delegated?.ratio ?? memory.delegated,
      solo: fit.solo?.ratio ?? memory.solo,
    },
  }
}

/** 渡す行。群が1つも無ければ空文字列。 */
export function estimateFitLine(fit: EstimateFit): string {
  const groups = [
    ...(fit.delegated === undefined ? [] : [{ word: "委譲あり", group: fit.delegated }]),
    ...(fit.solo === undefined ? [] : [{ word: "委譲なし", group: fit.solo }]),
  ]
  if (groups.length === 0) {
    return ""
  }
  const parts = groups.map(({ word, group }, index) =>
    index === 0
      ? `${word} 直近${String(group.count)}件で実際は見込みの上限の${ratioWord(group)}倍（範囲に入ったのは${String(group.inRange)}件）`
      : `${word} 直近${String(group.count)}件で${ratioWord(group)}倍（${String(group.inRange)}件）`,
  )
  return `- 見積もりの当たり: ${parts.join("、")}`
}

function ratioWord(group: EstimateFitGroup): string {
  return group.ratio.toFixed(1)
}
