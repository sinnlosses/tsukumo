// 広げた地図のモジュールの2行目に出す、選んだレイヤーの値の行。

import type { MapViewBox } from "../../../shared/architecture-map/map-view.ts"
import type { MapLayer } from "./architecture-map-selection.ts"

export type LayerRow = { readonly text: string; readonly emphasis: "main" | "sub" }

const ROWS_OF = {
  structure: () => [],
  reason: reasonRowsOf,
  change: changeRowsOf,
} as const satisfies Record<MapLayer, (box: MapViewBox) => readonly LayerRow[]>

/** レイヤーごとの2行目。構造は役割を別に描くので空。 */
export function layerRowsOf(box: MapViewBox, layer: MapLayer): readonly LayerRow[] {
  return ROWS_OF[layer](box)
}

function reasonRowsOf(box: MapViewBox): readonly LayerRow[] {
  const adrs = box.adrs ?? []
  if (adrs.length === 0) {
    return [{ text: "決定の記録なし", emphasis: "main" }]
  }
  return [
    { text: `決定の記録 ${String(adrs.length)}件`, emphasis: "main" },
    ...adrs.map((adr): LayerRow => ({
      text: adr.number === undefined ? adr.title : `${adr.number} ${adr.title}`,
      emphasis: "sub",
    })),
  ]
}

function changeRowsOf(box: MapViewBox): readonly LayerRow[] {
  const frequency = box.changeFrequency
  if (frequency === undefined) {
    return [{ text: "集計の外", emphasis: "main" }]
  }
  return [
    { text: `${String(frequency.commitCount)} commits`, emphasis: "main" },
    { text: `最終 ${frequency.lastChangedOn ?? "—"}`, emphasis: "sub" },
  ]
}
