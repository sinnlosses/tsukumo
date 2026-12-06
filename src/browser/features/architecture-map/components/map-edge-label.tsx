// モジュールより手前に描くエッジの字。両端のモジュールのあいだのすき間に置く。

import type { ReactElement } from "react"

import type { MapBoxRect } from "../domain/architecture-map-geometry.ts"
import styles from "./architecture-map-diagram.module.css"

type Ends = { readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }

/** 線の端から 15%〜85% に収める。すき間の無い向きでは線の中点。 */
export function labelPointOf(
  ends: Ends,
  from: MapBoxRect,
  to: MapBoxRect,
): { readonly x: number; readonly y: number } {
  const { x1, y1, x2, y2 } = ends
  const gapX = to.x > from.x + from.width ? (from.x + from.width + to.x) / 2 : (x1 + x2) / 2
  const along = x2 === x1 ? 0.5 : Math.min(0.85, Math.max(0.15, (gapX - x1) / (x2 - x1)))
  return { x: x1 + along * (x2 - x1), y: y1 + along * (y2 - y1) }
}

export function LabelMark(props: {
  readonly text: string
  readonly at: { readonly x: number; readonly y: number }
}): ReactElement {
  return (
    <text x={props.at.x} y={props.at.y + 4} textAnchor="middle" className={styles["edge-label"]}>
      {props.text}
    </text>
  )
}
