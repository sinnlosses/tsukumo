// 広げた地図のエッジを、選んだレイヤーの問いに合わせて濃く描くか薄く描くかを決める。

import type { MapLayer } from "../architecture-map-selection.ts"

export type EdgeKind = "actual" | "undeclared" | "intended" | "cycle" | "coupling"
export type EdgeTone = "strong" | "faint"

type EdgeToneInput = {
  readonly kind: EdgeKind
  /** 理由（reason）が書かれている。 */
  readonly hasReason: boolean
  /** 指した箱が端にある。 */
  readonly touchesPointed: boolean
}

const TONE_OF = {
  structure: ({ touchesPointed }) => (touchesPointed ? "strong" : "faint"),
  reason: ({ kind, hasReason, touchesPointed }) =>
    kind === "intended" && (hasReason || touchesPointed) ? "strong" : "faint",
  change: () => "faint",
  sign: () => "faint",
} as const satisfies Record<MapLayer, (input: EdgeToneInput) => EdgeTone>

/** ずれたエッジはどのレイヤーでも濃い。 */
export function edgeToneOf(
  layer: MapLayer,
  kind: EdgeKind,
  hasReason: boolean,
  touchesPointed: boolean,
): EdgeTone {
  return kind === "undeclared" ? "strong" : TONE_OF[layer]({ kind, hasReason, touchesPointed })
}

/** エッジの字をモジュールより手前に描くレイヤーと種類。 */
export function labelInFront(layer: MapLayer, kind: EdgeKind): boolean {
  return layer === "reason" && kind === "intended"
}
