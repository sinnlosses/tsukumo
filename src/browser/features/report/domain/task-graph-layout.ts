// タスクの依存図の配置。列は依存の深さ、列の中は書いた順。
// 列と矢印で描けるときだけ、カードの縦の位置・図の高さ・矢印の端の縦の位置を rem で決める（描く側は CSS の変数で受ける）。

import type { ReportTaskGraph } from "../../../../shared/report/report-block-diagram.ts"
import { type TaskGraphEdge, taskGraphOrderOf } from "../../../../shared/report/task-graph-order.ts"

/** 列と矢印の形の寸法（rem）。カードは題を 2 行で切った固定の高さ。 */
export const TASK_GRAPH_METRICS = {
  cardHeight: 6.5,
  rowGap: 0.75,
  columnGap: 3,
} as const satisfies Record<string, number>

/** 列と矢印で描く列の数の上限。超えると 1 列が狭く、ID と状態の印が 1 行に入らない。 */
const MAX_ARROW_COLUMNS = 3

export type TaskGraphCard = {
  readonly id: string
  /** このタスクより先に済ませる ID（書き手の対の前を `tasks` の並び順で）。 */
  readonly after: readonly string[]
}

type TaskGraphExit = {
  /** 矢印の元のカードの縦の中央（rem）。 */
  readonly from: number
  /** 矢印の先のカードの縦の中央（rem）。 */
  readonly to: number
}

export type TaskGraphLayout =
  | { readonly kind: "cards"; readonly columns: readonly (readonly TaskGraphCard[])[] }
  | {
      readonly kind: "arrows"
      /** 図の高さ（rem）。最も高い列の高さ。 */
      readonly height: number
      readonly columns: readonly {
        readonly cards: readonly (TaskGraphCard & { readonly top: number })[]
        /** 次の列への矢印。最後の列は空。 */
        readonly exits: readonly TaskGraphExit[]
      }[]
    }

/**
 * 対が 1 件以上・全部の対が隣の列をつなぐ・列が {@link MAX_ARROW_COLUMNS} 以下なら `arrows`、ほかは `cards`。
 * 隣の列を越える対は、矢印がカードの裏を通ってつながっていない 2 本に読めるので、矢印を描かない形にする。
 */
export function taskGraphLayoutOf(part: Pick<ReportTaskGraph, "tasks" | "edges">): TaskGraphLayout {
  const edges = distinctEdges(part.edges)
  const order = taskGraphOrderOf(part.tasks, edges)
  const depthOf = (id: string): number =>
    order.kind === "ordered" ? (order.depthOf.get(id) ?? 0) : 0
  const columnCount = Math.max(...part.tasks.map(depthOf)) + 1
  const columns = Array.from({ length: columnCount }, (_, depth) =>
    part.tasks
      .filter((id) => depthOf(id) === depth)
      .map((id) => ({ id, after: afterOf(id, part.tasks, edges) })),
  )
  const adjacentOnly = edges.every(([before, after]) => depthOf(after) - depthOf(before) === 1)
  if (edges.length === 0 || !adjacentOnly || columnCount > MAX_ARROW_COLUMNS) {
    return { kind: "cards", columns }
  }
  return arrowsOf(columns, edges)
}

function arrowsOf(
  columns: readonly (readonly TaskGraphCard[])[],
  edges: readonly TaskGraphEdge[],
): TaskGraphLayout {
  const { cardHeight, rowGap } = TASK_GRAPH_METRICS
  const columnHeight = (count: number): number => count * cardHeight + (count - 1) * rowGap
  const height = Math.max(...columns.map((cards) => columnHeight(cards.length)))
  const placed = columns.map((cards) => {
    const offset = (height - columnHeight(cards.length)) / 2
    return cards.map((card, index) => ({ ...card, top: offset + index * (cardHeight + rowGap) }))
  })
  const centerOf = new Map(
    placed.flat().map((card) => [card.id, card.top + cardHeight / 2] as const),
  )
  return {
    kind: "arrows",
    height,
    columns: placed.map((cards) => {
      const ids = new Set(cards.map((card) => card.id))
      return {
        cards,
        exits: edges.flatMap(([before, after]) => {
          const from = centerOf.get(before)
          const to = centerOf.get(after)
          return ids.has(before) && from !== undefined && to !== undefined ? [{ from, to }] : []
        }),
      }
    }),
  }
}

/** 同じ対の重複は 1 本にする。 */
function distinctEdges(edges: readonly TaskGraphEdge[]): readonly TaskGraphEdge[] {
  return edges.filter(
    ([before, after], index) =>
      edges.findIndex(
        ([otherBefore, otherAfter]) => otherBefore === before && otherAfter === after,
      ) === index,
  )
}

function afterOf(
  id: string,
  tasks: readonly string[],
  edges: readonly TaskGraphEdge[],
): readonly string[] {
  return tasks.filter((candidate) =>
    edges.some(([before, after]) => before === candidate && after === id),
  )
}
