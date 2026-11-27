// 濃淡の読み方。3段の見本と、選んだレイヤーが何の量を表すかの1文。構造では出さない。

import type { ReactElement } from "react"

import type { MapLayer } from "./architecture-map-selection.ts"
import styles from "./map-layer-legend.module.css"

const LEGEND_SENTENCE = {
  reason: "濃いほど決定の記録が多い",
  change: "濃いほど30日の commits が多い",
} as const satisfies Record<Exclude<MapLayer, "structure">, string>

export function MapLayerLegend(props: {
  readonly layer: Exclude<MapLayer, "structure">
}): ReactElement {
  return (
    <span className={styles["legend"]} data-testid="map-layer-legend">
      <span className={styles["swatches"]} aria-hidden="true">
        <span className={styles["swatch-1"]} />
        <span className={styles["swatch-2"]} />
        <span className={styles["swatch-3"]} />
      </span>
      <span>{LEGEND_SENTENCE[props.layer]}</span>
    </span>
  )
}
