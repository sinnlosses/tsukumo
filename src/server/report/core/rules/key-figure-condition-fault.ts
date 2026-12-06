// `Report.keyFigureConditions`（計測条件）の、形では言えない規約の検査。条件は `keyFigures` があるときだけ渡せる。

export type KeyFigureConditionsFaultKind = "key-figure-conditions-without-key-figures"

export type KeyFigureConditionsFault = {
  readonly kind: KeyFigureConditionsFaultKind
  readonly pointer: string
}

/** 根の `Report`（`index` 番目）の `keyFigureConditions` の違反。`keyFigureConditions` が無ければ空。 */
export function keyFigureConditionsFaults(
  report: Readonly<Record<string, unknown>>,
  index: number,
): readonly KeyFigureConditionsFault[] {
  const { keyFigureConditions, keyFigures } = report
  if (keyFigureConditions === undefined) {
    return []
  }
  if (Array.isArray(keyFigures) && keyFigures.length > 0) {
    return []
  }
  return [
    {
      kind: "key-figure-conditions-without-key-figures",
      pointer: `/components/${String(index)}/keyFigureConditions`,
    },
  ]
}
