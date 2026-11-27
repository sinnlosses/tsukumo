// 選んだレイヤーの量を、図のモジュールの地の濃淡の段（0〜3）にする。
// 段は今の図の中で量を比べる表示の刻みで、兆候を選ぶ規則や閾値ではない。

import type { MapView, MapViewBox } from "../../../shared/architecture-map/map-view.ts"
import type { MapLayer } from "./architecture-map-selection.ts"

export type ShadeStep = 0 | 1 | 2 | 3

/** 図の箱ごとの段。最大値の3分の2以上が3、3分の1以上が2、0より大きければ1、0は0。構造は量を持たないので空。 */
export function shadeStepsOf(view: MapView, layer: MapLayer): ReadonlyMap<string, ShadeStep> {
  if (layer === "structure") {
    return new Map()
  }
  const amounts = view.boxes.map((box) => [box.id, layerAmountOf(box, layer)] as const)
  const max = Math.max(0, ...amounts.map(([, amount]) => amount))
  return new Map(amounts.map(([id, amount]) => [id, stepOf(amount, max)]))
}

/** レイヤーが濃淡で表す量。レイヤーごとに1つ。 */
function layerAmountOf(box: MapViewBox, layer: Exclude<MapLayer, "structure">): number {
  return layer === "reason" ? (box.adrs?.length ?? 0) : (box.changeFrequency?.commitCount ?? 0)
}

function stepOf(amount: number, max: number): ShadeStep {
  if (amount <= 0 || max <= 0) {
    return 0
  }
  if (amount * 3 >= max * 2) {
    return 3
  }
  if (amount * 3 >= max) {
    return 2
  }
  return 1
}
