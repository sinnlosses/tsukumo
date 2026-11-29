// 箱の定義（置き場・役割・つながり）を、地図のファイルだけから引く。作り手は呼ばない。エージェントの道具 `map_box` が返す中身。

import type {
  ArchitectureMap,
  MapAcknowledged,
  MapLevel,
  MapLinks,
  MapMeasures,
  MapSign,
  MapTrend,
} from "../../../shared/architecture-map/architecture-map.ts"
import type { MapBoxIndexEntry, MapViewBox } from "../../../shared/architecture-map/map-view.ts"
import { acknowledgedWithin, parentsOf, signCountOf, signsWithin } from "./map-sign.ts"
import { type BoxIndex, type BoxNode, boxIndexOf, mapViewOf } from "./map-view.ts"

type BoxSummary = {
  readonly id: string
  readonly title: string
  readonly level: MapLevel
  readonly summary?: string
}

type BoxEdge = {
  /** 相手の箱の ID・表示名。 */
  readonly id: string
  readonly title: string
  /** `out` はこの箱から相手へ、`in` は相手からこの箱へ。 */
  readonly direction: "out" | "in"
  readonly count: number
}

export type MapBoxOutcome =
  | { readonly kind: "list"; readonly boxes: readonly BoxSummary[] }
  | {
      readonly kind: "box"
      readonly id: string
      readonly title: string
      readonly level: MapLevel
      readonly summary?: string
      readonly purpose?: string
      readonly overview?: string
      readonly paths: readonly string[]
      readonly links?: MapLinks
      readonly entrypoints?: readonly string[]
      readonly parent?: string
      readonly children: readonly string[]
      readonly edges: readonly BoxEdge[]
      readonly problems: MapViewBox["problems"]
      /** 物差しの欄がある地図だけ。件数・元の兆候・集計期間。 */
      readonly signCount?: NonNullable<MapViewBox["signCount"]>
      readonly signs?: readonly MapSign[]
      /** 承知した兆候。件数には数えない。 */
      readonly acknowledged?: readonly MapAcknowledged[]
      readonly trend?: MapTrend
      readonly window?: MapMeasures["window"]
    }
  | { readonly kind: "unknown-box" }

/** `id`（別名でもよい）が無ければ大・中の箱の一覧、あればその箱の定義。知らない ID は `unknown-box`。 */
export function mapBoxOf(map: ArchitectureMap, id?: string): MapBoxOutcome {
  const index = boxIndexOf(map.boxes)
  if (id === undefined) {
    return {
      kind: "list",
      boxes: index.order.filter((node) => node.level < 3).map(summaryOf),
    }
  }
  const node = index.nodes.get(index.aliases.get(id) ?? id)
  if (node === undefined) {
    return { kind: "unknown-box" }
  }
  const view = mapViewOf(map, { kind: "level", level: node.level })
  if (view.kind !== "ready") {
    return { kind: "unknown-box" }
  }
  const titleOf = (boxId: string) => index.nodes.get(boxId)?.title ?? boxId
  const edges = view.view.edges.flatMap((edge): BoxEdge[] => {
    if (edge.from === node.id) {
      return [{ id: edge.to, title: titleOf(edge.to), direction: "out", count: edge.count }]
    }
    return edge.to === node.id
      ? [{ id: edge.from, title: titleOf(edge.from), direction: "in", count: edge.count }]
      : []
  })
  return {
    kind: "box",
    id: node.id,
    title: node.title,
    level: node.level,
    ...(node.summary === undefined ? {} : { summary: node.summary }),
    ...(node.purpose === undefined ? {} : { purpose: node.purpose }),
    ...(node.overview === undefined ? {} : { overview: node.overview }),
    paths: node.paths,
    ...(node.links === undefined ? {} : { links: node.links }),
    ...(node.entrypoints === undefined ? {} : { entrypoints: node.entrypoints }),
    ...(node.parentId === undefined ? {} : { parent: node.parentId }),
    children: node.childIds,
    edges,
    problems: view.view.boxes.find((box) => box.id === node.id)?.problems ?? [],
    ...signsOf(map, index, node.id),
  }
}

export function mapBoxIndexOf(map: ArchitectureMap): readonly MapBoxIndexEntry[] {
  const index = boxIndexOf(map.boxes)
  return index.order.map((node) => ({
    id: node.id,
    title: node.title,
    level: node.level,
    ...(node.summary === undefined ? {} : { summary: node.summary }),
    ...(node.parentId === undefined ? {} : { parent: node.parentId }),
    aliases: [...index.aliases].filter(([, id]) => id === node.id).map(([alias]) => alias),
  }))
}

function signsOf(map: ArchitectureMap, index: BoxIndex, boxId: string) {
  if (map.measures === undefined) {
    return {}
  }
  const parents = parentsOf(index.order)
  return {
    signCount: signCountOf(map.measures.signs, parents, boxId),
    signs: signsWithin(map.measures.signs, parents, boxId),
    ...(map.measures.acknowledged === undefined
      ? {}
      : { acknowledged: acknowledgedWithin(map.measures.acknowledged, parents, boxId) }),
    ...(map.measures.trend === undefined ? {} : { trend: map.measures.trend }),
    window: map.measures.window,
  }
}

function summaryOf(node: BoxNode): BoxSummary {
  return {
    id: node.id,
    title: node.title,
    level: node.level,
    ...(node.summary === undefined ? {} : { summary: node.summary }),
  }
}
