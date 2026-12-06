// 濃淡の読み方。3段の見本と、選んだレイヤーが何の量を表すかの1文。構造では出さない。
// 変化は、前回の閲覧との差分があるあいだ前回からの commits を読む文に替わり、基準と比べられないときはそのことの1行が添う。

import type { ReactElement } from "react"

import type { MapLayer } from "../architecture-map-selection.ts"
import { incomparableTextOf } from "../domain/map-since-viewed.ts"
import { useMapSinceViewed } from "../use-architecture-map.ts"
import styles from "./map-layer-legend.module.css"

const LEGEND_SENTENCE = {
  reason: "濃いほど決定の記録が多い",
  change: "濃いほど30日の commits が多い",
  sign: "濃いほど兆候が多い",
} as const satisfies Record<Exclude<MapLayer, "structure">, string>

const SINCE_VIEWED_SENTENCE = "濃いほど前回の閲覧からの commits が多い"

export function MapLayerLegend(props: {
  readonly layer: Exclude<MapLayer, "structure">
}): ReactElement {
  const sinceViewed = useMapSinceViewed()
  const sentence =
    props.layer === "change" && sinceViewed.kind === "diff"
      ? SINCE_VIEWED_SENTENCE
      : LEGEND_SENTENCE[props.layer]
  return (
    <span className={styles["legend"]} data-testid="map-layer-legend">
      <span className={styles["swatches"]} aria-hidden="true">
        <span className={styles["swatch-1"]} />
        <span className={styles["swatch-2"]} />
        <span className={styles["swatch-3"]} />
      </span>
      <span>{sentence}</span>
      {props.layer === "change" && sinceViewed.kind === "incomparable" && (
        <span data-testid="map-since-viewed-notice">{incomparableTextOf(sinceViewed)}</span>
      )}
    </span>
  )
}
