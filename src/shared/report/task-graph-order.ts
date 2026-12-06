// タスクの依存図の ID と依存の対から、輪の有無と ID ごとの深さを決める。
// 入力の検査（輪を落とす）と描く側の配置（列を決める）が同じ辿り方を使う。

/** 依存の対 `[前, 後]`。前が済むと後に着手できる。 */
export type TaskGraphEdge = readonly [before: string, after: string]

export type TaskGraphOrder =
  | {
      readonly kind: "ordered"
      /** 前の最長の連鎖の長さ。前の無い ID は 0。 */
      readonly depthOf: ReadonlyMap<string, number>
    }
  | { readonly kind: "cyclic" }

/**
 * 前の残っていない ID を段ごとに外していく（Kahn 法）。外した段の番号がその ID の深さになり、外せない ID が残れば輪がある。
 * 並びに無い ID を指す対と自分自身への対は辿らない（どちらも入力の検査が別に落とす）。
 */
export function taskGraphOrderOf(
  tasks: readonly string[],
  edges: readonly TaskGraphEdge[],
): TaskGraphOrder {
  const listed = new Set(tasks)
  const followed = edges.filter(
    ([before, after]) => before !== after && listed.has(before) && listed.has(after),
  )
  return peeled(tasks, followed, 0, new Map())
}

function peeled(
  remaining: readonly string[],
  edges: readonly TaskGraphEdge[],
  depth: number,
  depthOf: ReadonlyMap<string, number>,
): TaskGraphOrder {
  if (remaining.length === 0) return { kind: "ordered", depthOf }
  const waiting = new Set(remaining)
  const free = remaining.filter(
    (id) => !edges.some(([before, after]) => after === id && waiting.has(before)),
  )
  if (free.length === 0) return { kind: "cyclic" }
  const freed = new Set(free)
  return peeled(
    remaining.filter((id) => !freed.has(id)),
    edges,
    depth + 1,
    new Map([...depthOf, ...free.map((id) => [id, depth] as const)]),
  )
}
