// タスクの依存図の配置。列は依存の深さ、列の中は書いた順。
// 矢印で描く形（columns・tracks）は、カードの縦の位置・図の高さ・矢印の端と通り道の位置をすべて rem で決める（描く側は受けて引くだけ）。

import { sortBy } from "remeda"

import type { ReportTaskGraph } from "../../../../shared/report/report-block-diagram.ts"
import { type TaskGraphEdge, taskGraphOrderOf } from "../../../../shared/report/task-graph-order.ts"

/** 矢印で描く形の寸法（rem）。列の形のカードは題を 2 行、積む形のカードは題を 1 行で切った固定の高さ。 */
export const TASK_GRAPH_METRICS = {
  cardHeight: 6.5,
  rowGap: 0.75,
  columnGap: 3,
  stackCardHeight: 5,
  depthGap: 1.5,
  /** 通り道どうしの間隔の上限。 */
  trackGap: 0.75,
  /** 最も内側の通り道からカードの左端まで。矢じりが入る。 */
  trackInset: 1,
  /** 通り道の帯の幅の上限。超えると通り道の間隔を詰める。 */
  maxTrackWidth: 7,
} as const satisfies Record<string, number>

/** 列の形で描く列の数の上限。超えると 1 列が狭く、ID と状態の印が 1 行に入らない。 */
const MAX_COLUMNS = 3

export type TaskGraphCard = {
  readonly id: string
  /** このタスクより先に済ませる ID（書き手の対の前を `tasks` の並び順で）。 */
  readonly after: readonly string[]
}

type PlacedCard = TaskGraphCard & { readonly top: number }

type TaskGraphExit = {
  /** 矢印の元のカードの縦の中央（rem）。 */
  readonly from: number
  /** 矢印の先のカードの縦の中央（rem）。 */
  readonly to: number
}

/** 通り道を通る矢印 1 本。元のカードの左端から通り道へ出て縦に下り、先のカードの左端へ入る。 */
type TaskGraphRoute = {
  /** 通り道の横の位置（rem。帯の左端から）。 */
  readonly x: number
  /** 元のカードの出口の縦の位置（rem）。 */
  readonly from: number
  /** 先のカードの入口の縦の位置（rem）。 */
  readonly to: number
}

export type TaskGraphLayout =
  | { readonly kind: "cards"; readonly columns: readonly (readonly TaskGraphCard[])[] }
  | {
      readonly kind: "columns"
      /** 図の高さ（rem）。最も高い列の高さ。 */
      readonly height: number
      readonly columns: readonly {
        readonly cards: readonly PlacedCard[]
        /** 次の列への矢印。最後の列は空。 */
        readonly exits: readonly TaskGraphExit[]
      }[]
    }
  | {
      readonly kind: "tracks"
      readonly height: number
      /** カードの左に取る通り道の帯の幅（rem）。カードはこの右に全幅で積む。 */
      readonly trackWidth: number
      /** 深さの組。積む順は深さの順で、同じ深さは書いた順。 */
      readonly columns: readonly (readonly PlacedCard[])[]
      readonly routes: readonly TaskGraphRoute[]
    }

/**
 * 対が 0 件なら `cards`。全部の対が隣の列をつなぎ、列が {@link MAX_COLUMNS} 以下なら `columns`。ほか（4 列以上・隣の列を越える対）は `tracks`。
 * 列の形は隣の列の間にしか矢印を引けない（越える対はカードの裏を通り、つながっていない 2 本に読める）。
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
  if (edges.length === 0) {
    return { kind: "cards", columns }
  }
  const adjacentOnly = edges.every(([before, after]) => depthOf(after) - depthOf(before) === 1)
  return adjacentOnly && columnCount <= MAX_COLUMNS
    ? columnLayoutOf(columns, edges)
    : trackLayoutOf(columns, edges)
}

function columnLayoutOf(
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
    kind: "columns",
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

/** 対 1 つが積んだカードの並びで占める区間。端は元と先のカードの並びの番号 + 0.5 の開区間。 */
type Span = {
  readonly source: PlacedCard
  readonly target: PlacedCard
  readonly start: number
  readonly end: number
}

/**
 * カードを深さの順に 1 列に積み、対ごとに通り道を 1 本割り当てる。
 * 入口は先のカードの上半分を等分して内側の通り道ほど上、出口は元のカードの下半分を等分して外側の通り道ほど上に置く。
 * この順で、同じカードに出入りする線どうしが交わらない。
 */
function trackLayoutOf(
  columns: readonly (readonly TaskGraphCard[])[],
  edges: readonly TaskGraphEdge[],
): TaskGraphLayout {
  const { stackCardHeight, trackGap, trackInset, maxTrackWidth } = TASK_GRAPH_METRICS
  const stacked = stackedOf(columns)
  const stack = stacked.flat()
  const positionOf = new Map(stack.map((card, index) => [card.id, { card, index }] as const))
  const spans = edges.flatMap(([before, after]): readonly Span[] => {
    const source = positionOf.get(before)
    const target = positionOf.get(after)
    return source === undefined || target === undefined
      ? []
      : [
          {
            source: source.card,
            target: target.card,
            start: source.index + 0.5,
            end: target.index + 0.5,
          },
        ]
  })
  const trackOf = tracksOf(spans)
  const track = (span: Span): number => trackOf.get(span) ?? 0
  const trackCount = new Set(trackOf.values()).size
  const gap = Math.min(trackGap, (maxTrackWidth - trackInset) / trackCount)
  const trackWidth = trackInset + trackCount * gap
  const half = stackCardHeight / 2
  return {
    kind: "tracks",
    height: (stack.at(-1)?.top ?? 0) + stackCardHeight,
    trackWidth,
    columns: stacked,
    routes: spans.map((span) => {
      const incoming = sortBy(
        spans.filter((other) => other.target === span.target),
        track,
      )
      const outgoing = sortBy(
        spans.filter((other) => other.source === span.source),
        [track, "desc"],
      )
      return {
        x: trackWidth - trackInset - track(span) * gap,
        from:
          span.source.top + half + (half * (outgoing.indexOf(span) + 1)) / (outgoing.length + 1),
        to: span.target.top + (half * (incoming.indexOf(span) + 1)) / (incoming.length + 1),
      }
    }),
  }
}

function stackedOf(
  columns: readonly (readonly TaskGraphCard[])[],
): readonly (readonly PlacedCard[])[] {
  const { stackCardHeight, rowGap, depthGap } = TASK_GRAPH_METRICS
  return columns.reduce<readonly (readonly PlacedCard[])[]>((stacked, cards) => {
    const last = stacked.flat().at(-1)
    const start = last === undefined ? 0 : last.top + stackCardHeight + depthGap
    return [
      ...stacked,
      cards.map((card, index) => ({ ...card, top: start + index * (stackCardHeight + rowGap) })),
    ]
  }, [])
}

/**
 * 区間の短い順（同じなら元が上の順）に、区間の重なる対の無い最も内側の通り道（0 がカード寄り）へ置く。
 * 開区間なので、一本道の A → B と B → C は同じ通り道に入る。
 */
function tracksOf(spans: readonly Span[]): ReadonlyMap<Span, number> {
  const assigned = sortBy(
    spans,
    (span) => span.end - span.start,
    (span) => span.start,
  ).reduce<readonly (readonly [Span, number])[]>((done, span) => {
    const taken = done
      .filter(([other]) => other.start < span.end && span.start < other.end)
      .map(([, track]) => track)
    return [...done, [span, lowestFreeOf(taken, 0)]]
  }, [])
  return new Map(assigned)
}

function lowestFreeOf(taken: readonly number[], track: number): number {
  return taken.includes(track) ? lowestFreeOf(taken, track + 1) : track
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
