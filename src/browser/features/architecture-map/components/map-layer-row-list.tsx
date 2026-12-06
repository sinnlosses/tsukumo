// 箱の名前の下に、レイヤーの値の行を描く。描く行は矩形に入る分（基線の数）まで。

import type { ReactElement } from "react"

import type { LayerRow } from "../domain/map-layer-row-list.ts"
import styles from "./architecture-map-diagram.module.css"

export function LayerRows(props: {
  readonly rows: readonly LayerRow[]
  readonly baselines: readonly number[]
  readonly x: number
  readonly fontSize: number
  readonly clipId: string
}): ReactElement {
  const shown = props.rows.slice(0, props.baselines.length)
  return (
    <text fontSize={props.fontSize} clipPath={`url(#${props.clipId})`} data-layer-rows>
      {shown.map((row, index) => (
        <tspan
          key={`${String(index)}:${row.text}`}
          x={props.x}
          y={props.baselines[index]}
          className={row.emphasis === "main" ? styles["box-row-main"] : styles["box-row-sub"]}
        >
          {row.text}
        </tspan>
      ))}
    </text>
  )
}
