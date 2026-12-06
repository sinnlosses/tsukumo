// 変えた中の箱を、大の箱ごとに件数の多い順の札へ並べる。
// 中を持たない変更と、`middles` に無い箱は数えない。

import type { ChangedFile } from "../../../../shared/report/changed-file.ts"
import type { BoxChangeCount, ReportMap } from "../../../../shared/report/report-map.ts"

/** 大の箱1つに並べる札の上限。 */
const MIDDLE_TAG_LIMIT = 3

/** 変えた中の箱1つの札。 */
export type MiddleTag = {
  readonly id: string
  readonly title: string
  readonly count: BoxChangeCount
}

/** 大の箱1つの札（件数の多い順に上限まで）と、超えて出さない中の箱の数。 */
export type MiddleTags = {
  readonly tags: readonly MiddleTag[]
  readonly rest: number
}

/** 大の箱の ID から札への写像。変えた中の箱を持たない大の箱は入らない。 */
export function changedMiddleTagsOf(
  map: ReportMap,
  changed: readonly ChangedFile[],
): ReadonlyMap<string, MiddleTags> {
  const titles = new Map(map.middles.map((middle) => [middle.id, middle.title]))
  const order = new Map(map.middles.map((middle, position) => [middle.id, position]))
  const boxesOf = new Map(map.files.map((file) => [file.path, file.boxes]))
  const byLarge = new Map<string, Map<string, BoxChangeCount>>()
  for (const file of changed) {
    const [large, middle] = boxesOf.get(file.path) ?? []
    if (large === undefined || middle === undefined || !titles.has(middle)) {
      continue
    }
    const counts = byLarge.get(large) ?? new Map<string, BoxChangeCount>()
    const count = counts.get(middle) ?? { added: 0, other: 0 }
    counts.set(
      middle,
      file.change === "added"
        ? { ...count, added: count.added + 1 }
        : { ...count, other: count.other + 1 },
    )
    byLarge.set(large, counts)
  }
  return new Map(
    [...byLarge].map(([large, counts]) => {
      const sorted = [...counts]
        .map(([id, count]): MiddleTag => ({ id, title: titles.get(id) ?? id, count }))
        .toSorted(
          (a, b) =>
            b.count.added + b.count.other - (a.count.added + a.count.other) ||
            (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
        )
      return [
        large,
        {
          tags: sorted.slice(0, MIDDLE_TAG_LIMIT),
          rest: Math.max(0, sorted.length - MIDDLE_TAG_LIMIT),
        },
      ]
    }),
  )
}
