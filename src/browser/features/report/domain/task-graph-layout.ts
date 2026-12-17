// タスクの依存図の配置。列は依存の深さ、列の中は書いた順。
// 矢印で描く形（columns・tracks）は、カードの高さ・縦の位置・図の高さ・矢印の端と通り道の位置をすべて rem で決める（描く側は受けて引くだけ）。

import { sortBy } from "remeda"

import type { ReportTaskGraph } from "../../../../shared/report/report-block-diagram.ts"
import { type TaskGraphEdge, taskGraphOrderOf } from "../../../../shared/report/task-graph-order.ts"

/** 矢印で描く形の寸法（rem）。列の形のカードは題を 2 行、積む形のカードは題を 1 行で切った高さ。 */
export const TASK_GRAPH_METRICS = {
  cardHeight: 6.5,
  rowGap: 0.75,
  columnGap: 3,
  stackCardHeight: 5,
  /** 置き場に無い ID のカード。ID の 1 行だけ。 */
  bareCardHeight: 2.5,
  afterRowHeight: 1.5,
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

/** 配置の前の 1 枚。高さは配置の種類と置き場の有無で決まる。 */
type SizedCard = TaskGraphCard & {
  readonly height: number
  /** 積む形で入ってくる対が 2 つ以上。「先に済ませる」の行を画面に出す。 */
  readonly merging: boolean
}

export type PlacedCard = SizedCard & { readonly top: number }

type IsListed = (id: string) => boolean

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
 * `isListed` が false を返す ID（置き場に無い）のカードは ID の 1 行の高さにする。省くと全部が置き場にある。
 */
export function taskGraphLayoutOf(
  part: Pick<ReportTaskGraph, "tasks" | "edges">,
  isListed: IsListed = () => true,
): TaskGraphLayout {
  const edges = distinctEdges(part.edges)
  const order = taskGraphOrderOf(part.tasks, edges)
  const depthOf = (id: string): number =>
    order.kind === "ordered" ? (order.depthOf.get(id) ?? 0) : 0
  const columnCount = Math.max(...part.tasks.map(depthOf)) + 1
  const cardsAt = (ids: readonly string[]): readonly TaskGraphCard[] =>
    ids.map((id) => ({ id, after: afterOf(id, part.tasks, edges) }))
  const columns = Array.from({ length: columnCount }, (_, depth) =>
    cardsAt(part.tasks.filter((id) => depthOf(id) === depth)),
  )
  if (edges.length === 0) {
    return { kind: "cards", columns }
  }
  // 対の無いタスクは、対のあるタスクの後ろに置く（深さ 0 の列に混ぜると、先頭のタスクからの矢印が跨ぐ）。
  const paired = new Set(edges.flat())
  const isolated = part.tasks.filter((id) => !paired.has(id))
  const adjacentOnly = edges.every(([before, after]) => depthOf(after) - depthOf(before) === 1)
  if (adjacentOnly && columnCount <= MAX_COLUMNS) {
    return columnLayoutOf(
      sizedOf(
        columns.map((cards, depth) => [
          ...cards.filter((card) => paired.has(card.id)),
          ...(depth === 0 ? cardsAt(isolated) : []),
        ]),
        "columns",
        isListed,
      ),
      edges,
    )
  }
  return trackLayoutOf(
    sizedOf(
      [
        ...columns.map((cards) => cards.filter((card) => paired.has(card.id))),
        ...(isolated.length === 0 ? [] : [cardsAt(isolated)]),
      ],
      "tracks",
      isListed,
    ),
    edges,
  )
}

/** 高さに合流の行の分を足す。 */
function sizedOf(
  columns: readonly (readonly TaskGraphCard[])[],
  kind: "columns" | "tracks",
  isListed: IsListed,
): readonly (readonly SizedCard[])[] {
  const { cardHeight, stackCardHeight, bareCardHeight, afterRowHeight } = TASK_GRAPH_METRICS
  const listedHeight = kind === "columns" ? cardHeight : stackCardHeight
  return columns.map((cards) =>
    cards.map((card) => {
      const merging = kind === "tracks" && card.after.length >= 2
      return {
        ...card,
        merging,
        height:
          (isListed(card.id) ? listedHeight : bareCardHeight) + (merging ? afterRowHeight : 0),
      }
    }),
  )
}

function columnLayoutOf(
  columns: readonly (readonly SizedCard[])[],
  edges: readonly TaskGraphEdge[],
): TaskGraphLayout {
  const { rowGap } = TASK_GRAPH_METRICS
  const columnHeight = (cards: readonly SizedCard[]): number =>
    cards.reduce((sum, card) => sum + card.height, 0) + (cards.length - 1) * rowGap
  const height = Math.max(...columns.map(columnHeight))
  const placed = columns.map((cards): readonly PlacedCard[] => {
    const offset = (height - columnHeight(cards)) / 2
    return cards.map((card, index) => ({
      ...card,
      top: offset + cards.slice(0, index).reduce((sum, above) => sum + above.height + rowGap, 0),
    }))
  })
  const centerOf = new Map(
    placed.flat().map((card) => [card.id, card.top + card.height / 2] as const),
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
  columns: readonly (readonly SizedCard[])[],
  edges: readonly TaskGraphEdge[],
): TaskGraphLayout {
  const { trackGap, trackInset, maxTrackWidth } = TASK_GRAPH_METRICS
  const stacked = stackedOf(columns)
  const stack = stacked.flat()
  const positionOf = new Map(stack.map((card, index) => [card.id, { card, index }] as const))
  const spans = edges.flatMap((edge): readonly Span[] => {
    const source = positionOf.get(edge[0])
    const target = positionOf.get(edge[1])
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
  return {
    kind: "tracks",
    height: Math.max(0, ...stack.map((card) => card.top + card.height)),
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
      const sourceHalf = span.source.height / 2
      const targetHalf = span.target.height / 2
      return {
        x: trackWidth - trackInset - track(span) * gap,
        from:
          span.source.top +
          sourceHalf +
          (sourceHalf * (outgoing.indexOf(span) + 1)) / (outgoing.length + 1),
        to: span.target.top + (targetHalf * (incoming.indexOf(span) + 1)) / (incoming.length + 1),
      }
    }),
  }
}

function stackedOf(columns: readonly (readonly SizedCard[])[]): readonly (readonly PlacedCard[])[] {
  const { rowGap, depthGap } = TASK_GRAPH_METRICS
  return columns.reduce<readonly (readonly PlacedCard[])[]>((stacked, cards) => {
    const last = stacked.flat().at(-1)
    const start = last === undefined ? 0 : last.top + last.height + depthGap
    return [
      ...stacked,
      cards.reduce<readonly PlacedCard[]>((placed, card) => {
        const above = placed.at(-1)
        const top = above === undefined ? start : above.top + above.height + rowGap
        return [...placed, { ...card, top }]
      }, []),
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
