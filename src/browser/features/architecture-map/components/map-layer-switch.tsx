// 地図のレイヤーを1つだけ選ぶ切り替え。サイドバーの地図のタブと広げた地図が同じ状態を読む。
// 前回の閲覧から変わったモジュールがあるあいだ、「変化」の札に件数が添う。

import type { ReactElement } from "react"

import { SegmentedControl } from "../../../components/ui/segmented-control/segmented-control.tsx"
import { useArchitectureMapSelection } from "../architecture-map-selection.ts"
import { useArchitectureMapOverview, useMapSinceViewed } from "../use-architecture-map.ts"

export function MapLayerSwitch(): ReactElement {
  const layer = useArchitectureMapSelection((state) => state.layer)
  const chooseLayer = useArchitectureMapSelection((state) => state.chooseLayer)
  const sinceViewed = useMapSinceViewed()
  const overview = useArchitectureMapOverview()
  // 数えるのは全体の図に並ぶモジュール。子のモジュールの変更は親にも含まれるので、別に数えない
  const changedCount =
    sinceViewed.kind === "diff" && overview.kind === "ready"
      ? overview.view.boxes.filter((box) => (sinceViewed.commits.get(box.id) ?? 0) > 0).length
      : 0
  const hasMeasures = overview.kind === "ready" && overview.view.measures !== undefined
  const items = [
    { value: "structure", label: "構造" },
    { value: "reason", label: "理由" },
    { value: "change", label: "変化", ...(changedCount > 0 ? { count: changedCount } : {}) },
    ...(hasMeasures ? [{ value: "sign", label: "兆候" } as const] : []),
  ] as const
  return (
    <SegmentedControl
      label="レイヤー"
      size="sm"
      value={layer}
      items={items}
      onChange={chooseLayer}
    />
  )
}
