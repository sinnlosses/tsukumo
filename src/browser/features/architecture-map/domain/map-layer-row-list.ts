// 広げた地図のモジュールの2行目に出す、選んだレイヤーの値の行。

import type { MapViewBox } from "../../../../shared/architecture-map/map-view.ts"
import type { MapLayer } from "../architecture-map-selection.ts"
import { signKindLabelOf } from "./map-sign-label.ts"
import {
  commitsSinceViewedOf,
  type MapSinceViewed,
  NO_MAP_SINCE_VIEWED,
} from "./map-since-viewed.ts"

export type LayerRow = { readonly text: string; readonly emphasis: "main" | "sub" }

/** レイヤーごとの2行目。構造は役割を別に描くので空。 */
export function layerRowsOf(
  box: MapViewBox,
  layer: MapLayer,
  sinceViewed: MapSinceViewed = NO_MAP_SINCE_VIEWED,
): readonly LayerRow[] {
  switch (layer) {
    case "structure":
      return []
    case "reason":
      return reasonRowsOf(box)
    case "change":
      return changeRowsOf(box, sinceViewed)
    case "sign":
      return signRowsOf(box)
  }
}

function signRowsOf(box: MapViewBox): readonly LayerRow[] {
  const count = box.signCount
  if (count === undefined || count.total === 0) {
    return [{ text: "兆候なし", emphasis: "main" }]
  }
  const kinds = Object.entries(count.byKind).map(([kind, n]) =>
    n >= 2 ? `${signKindLabelOf(kind)} ${String(n)}件` : signKindLabelOf(kind),
  )
  return [
    { text: `兆候 ${String(count.total)}件`, emphasis: "main" },
    { text: kinds.join("・"), emphasis: "sub" },
  ]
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

function changeRowsOf(box: MapViewBox, sinceViewed: MapSinceViewed): readonly LayerRow[] {
  const frequency = box.changeFrequency
  if (frequency === undefined) {
    return [{ text: "集計の外", emphasis: "main" }]
  }
  const since = commitsSinceViewedOf(sinceViewed, box.id)
  if (since !== undefined) {
    return [
      { text: `前回から ${String(since)} commits`, emphasis: "main" },
      { text: `30日 ${String(frequency.commitCount)} commits`, emphasis: "sub" },
    ]
  }
  return [
    { text: `${String(frequency.commitCount)} commits`, emphasis: "main" },
    { text: `最終 ${frequency.lastChangedOn ?? "—"}`, emphasis: "sub" },
  ]
}
