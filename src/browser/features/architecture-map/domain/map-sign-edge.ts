// 兆候のレイヤーで、広げた地図に足すエッジ。図のビューが運ぶ値を線にするだけで、数え直さない。

import type { MapView } from "../../../../shared/architecture-map/map-view.ts"

export type SignEdge = {
  readonly from: string
  readonly to: string
  readonly kind: "cycle" | "coupling"
  readonly label?: string
}

/** 循環依存の輪のエッジと、指したモジュールから隠れた結合の相手へのエッジ。 */
export function signEdgesOf(view: MapView, pointedId?: string): readonly SignEdge[] {
  const cycles = (view.cycleEdges ?? []).map((edge): SignEdge => ({
    from: edge.from,
    to: edge.to,
    kind: "cycle",
  }))
  const couplings =
    pointedId === undefined
      ? []
      : (view.boxes.find((box) => box.id === pointedId)?.couplings ?? []).map(
          (coupling): SignEdge => ({
            from: pointedId,
            to: coupling.box,
            kind: "coupling",
            label: `一緒に ${String(coupling.coChanges)}回`,
          }),
        )
  return [...cycles, ...couplings]
}
