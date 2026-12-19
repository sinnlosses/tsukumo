// 帯の配置の図の形（帯・結合子・箱・線）と、配置と描画が共有する字の寸法。

import type {
  GraphChange,
  GraphNodeShape,
  GraphTone,
} from "../../../../shared/report/graph-source.ts"

export type MarkedTone = Exclude<GraphTone, "none">

export type FoldBox = {
  readonly node: number
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly shape: GraphNodeShape
  readonly tone: GraphTone
  readonly change: GraphChange
  readonly lines: readonly string[]
  readonly notes: readonly string[]
}

export type FoldPath = {
  readonly points: readonly (readonly [number, number])[]
  readonly label: readonly string[]
  /** ラベルの1行目の基線の位置と寄せ方。 */
  readonly labelX: number
  readonly labelY: number
  readonly labelAnchor: "start" | "middle" | "end"
  readonly returns: boolean
  readonly dashed: boolean
  readonly tone: GraphTone
  readonly change: GraphChange
}

/** 帯の面の色。群の無い帯は `plain`、色の目印の無い群は地の色の番号（1〜3）、目印のある群はその色。 */
export type FoldBandLook =
  | { readonly kind: "plain" }
  | { readonly kind: "ground"; readonly ground: number }
  | { readonly kind: "tone"; readonly tone: MarkedTone }

export type FoldBand = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  /** 主経路の行の中央の高さ。番号と名前をこの高さにそろえる。 */
  readonly rowY: number
  /** 1 から。 */
  readonly number: number
  /** 群の名前を帯の左端の幅で折った行。群の無い帯は空。 */
  readonly nameLines: readonly string[]
  readonly look: FoldBandLook
}

/** 帯の切れ目の両端に置く丸の中の文字。`x`・`y` は丸の中心。 */
export type FoldConnector = {
  readonly letter: string
  readonly x: number
  readonly y: number
  readonly end: "send" | "receive"
}

export type GraphFoldFigure = {
  readonly width: number
  readonly height: number
  readonly bands: readonly FoldBand[]
  readonly connectors: readonly FoldConnector[]
  readonly boxes: readonly FoldBox[]
  readonly paths: readonly FoldPath[]
}

/** ノードごとの折った字と箱の高さ、どのノードにも揃える箱の幅・列のあいだ。 */
export type FoldMetrics = {
  readonly boxWidth: number
  readonly gap: number
  readonly lines: readonly (readonly string[])[]
  readonly notes: readonly (readonly string[])[]
  readonly heights: readonly number[]
}

export const LABEL_FONT_SIZE = 14
export const NOTE_FONT_SIZE = 12
export const EDGE_FONT_SIZE = 12
export const LABEL_LINE_HEIGHT = 18
export const NOTE_LINE_HEIGHT = 16
export const EDGE_LINE_HEIGHT = 15
export const CONNECTOR_RADIUS = 10
/** 帯の左端から番号と名前の字まで。 */
export const BAND_TEXT_INSET = 6
/** 帯の番号と名前の行の間隔。12px の字の矩形の高さ（15px）と同じだと、隣の行と接して重なりに数えられる。 */
export const BAND_LINE_HEIGHT = 16

export const emptyBox: FoldBox = {
  node: -1,
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  shape: "box",
  tone: "none",
  change: "unchanged",
  lines: [],
  notes: [],
}
