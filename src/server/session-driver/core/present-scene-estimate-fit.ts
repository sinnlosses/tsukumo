// いまの様子のうち、見積もりの当たり具合の渡す時機と文面。
// 群ごとに渡した丸めた補正倍率を覚え、どちらかが変わったときか群が初めて下限を越えたときだけ渡す。

/** 群1つぶんの当たり具合（件数・次の見込みに掛ける補正倍率・範囲に入った件数）。 */
export type EstimateFitGroup = {
  /** 群に入った件数（窓の中で新しい順に上限まで）。 */
  readonly count: number
  /** 次の見込みに掛ける補正倍率（実際 ÷ 見込みの中点の中央値・小数1桁・0.1 以上）。 */
  readonly multiplier: number
  /** 実際が見込みの範囲（下限以上・上限以下）に入った件数。 */
  readonly inRange: number
}

/** 委譲あり・なしの当たり具合。下限に満たない群は持たない。 */
export type EstimateFit = {
  readonly delegated?: EstimateFitGroup
  readonly solo?: EstimateFitGroup
}

/** 群ごとに渡した、丸めた補正倍率。 */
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
    (fit.delegated !== undefined && fit.delegated.multiplier !== memory.delegated) ||
    (fit.solo !== undefined && fit.solo.multiplier !== memory.solo)
  if (!changed) {
    return { memory }
  }
  return {
    delivery: fit,
    memory: {
      delegated: fit.delegated?.multiplier ?? memory.delegated,
      solo: fit.solo?.multiplier ?? memory.solo,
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
  const parts = groups.map(
    ({ word, group }) =>
      `${word} ${group.multiplier.toFixed(1)}倍（直近${String(group.count)}件中${String(group.inRange)}件が範囲内）`,
  )
  return `- 見積もりの当たり: 次の見込みは、見立てた下限と上限に次の倍率を掛けて言う。${parts.join("、")}`
}
