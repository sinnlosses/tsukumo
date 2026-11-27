// 地図のレイヤーを1つだけ選ぶ切り替え。サイドバーの地図のタブと広げた地図が同じ状態を読む。

import type { ReactElement } from "react"

import { SegmentedControl } from "../../components/ui/segmented-control/segmented-control.tsx"
import { type MapLayer, useArchitectureMapSelection } from "./architecture-map-selection.ts"

const LAYER_ITEMS = [
  { value: "structure", label: "構造" },
  { value: "reason", label: "理由" },
  { value: "change", label: "変化" },
] as const satisfies readonly { readonly value: MapLayer; readonly label: string }[]

export function MapLayerSwitch(): ReactElement {
  const layer = useArchitectureMapSelection((state) => state.layer)
  const chooseLayer = useArchitectureMapSelection((state) => state.chooseLayer)
  return (
    <SegmentedControl
      label="レイヤー"
      size="sm"
      value={layer}
      items={LAYER_ITEMS}
      onChange={chooseLayer}
    />
  )
}
