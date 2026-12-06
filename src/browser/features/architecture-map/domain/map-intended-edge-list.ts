// 説明の枠の「意図したつながり」。選んだモジュールが端になる意図したエッジを、理由の書かれたもの（1本ずつ）と、理由の無いもの（出どころごとの本数）に分ける。
// 理由と出どころは字のまま出す。意味を解かない。

import type { MapView, MapViewBox } from "../../../../shared/architecture-map/map-view.ts"

type IntendedEdge = MapView["intendedEdges"][number]

export type ReasonedEdgeRow = {
  readonly key: string
  readonly direction: "out" | "in"
  readonly counterpart: string
  readonly reason: string
  readonly origin: string
}

export type UnreasonedEdgeCount = { readonly origin: string; readonly count: number }

export type IntendedEdgeList = {
  readonly reasoned: readonly ReasonedEdgeRow[]
  readonly unreasoned: readonly UnreasonedEdgeCount[]
}

const NO_ORIGIN = "出どころの記録なし"

export function intendedEdgeListOf(box: MapViewBox, view: MapView): IntendedEdgeList {
  const own = view.intendedEdges.filter((edge) => edge.from === box.id || edge.to === box.id)
  const titleOf = (id: string) => view.boxes.find((candidate) => candidate.id === id)?.title ?? id
  const reasoned: ReasonedEdgeRow[] = []
  const counts = new Map<string, number>()
  for (const edge of own) {
    if (edge.reason === undefined) {
      const origin = originTextOf(edge.origin)
      counts.set(origin, (counts.get(origin) ?? 0) + 1)
    } else {
      reasoned.push(reasonedRowOf(box, edge, edge.reason, titleOf))
    }
  }
  const unreasoned = [...counts.entries()]
    .map(([origin, count]) => ({ origin, count }))
    .toSorted((a, b) => b.count - a.count || a.origin.localeCompare(b.origin))
  return { reasoned, unreasoned }
}

function originTextOf(origin?: string): string {
  if (origin === undefined) {
    return NO_ORIGIN
  }
  return origin === "definition" ? "定義" : origin
}

function reasonedRowOf(
  box: MapViewBox,
  edge: IntendedEdge,
  reason: string,
  titleOf: (id: string) => string,
): ReasonedEdgeRow {
  const direction = edge.from === box.id ? "out" : "in"
  const base = titleOf(direction === "out" ? edge.to : edge.from)
  const counterpart =
    edge.source === undefined
      ? base
      : `${base}（${titleOf(edge.source.from)} → ${titleOf(edge.source.to)}）`
  const key =
    edge.source === undefined
      ? `${edge.from}>${edge.to}>${reason}`
      : `${edge.from}>${edge.to}>${edge.source.from}>${edge.source.to}>${reason}`
  return { key, direction, counterpart, reason, origin: originTextOf(edge.origin) }
}
