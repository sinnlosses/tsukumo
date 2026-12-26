// 生成した入力のテストで使う、種を固定した乱数。同じ種は同じ列を返す。

import { seededRandom as seededFraction } from "../../scripts/dev/lib/acceptance-sample.ts"

export function seededRandom(seed: number): {
  readonly int: (min: number, max: number) => number
  readonly pick: <Item>(items: readonly [Item, ...Item[]]) => Item
} {
  const next = seededFraction(seed)
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1))
  return { int, pick: (items) => items[int(0, items.length - 1)] ?? items[0] }
}
