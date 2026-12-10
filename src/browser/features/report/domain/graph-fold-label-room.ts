// 折り返し配置の図を、エッジのラベルが viewBox の外へはみ出さない幅へ広げる。
// ラベルは線の脇から寄せの向きへ伸びるので、端の列ではみ出すことがある。viewBox の外の字は描かれずに切れる。

import { EDGE_FONT_SIZE, type FoldPath, type GraphFoldFigure } from "./graph-fold-figure.ts"
import { textWidth } from "./graph-fold-text.ts"

/** ラベルが左にはみ出す分だけ全体を右へずらし、右にはみ出す分だけ幅を足した図。 */
export function withLabelRoom(figure: GraphFoldFigure): GraphFoldFigure {
  const spans = figure.paths.flatMap(labelSpans)
  const shift = Math.ceil(Math.max(0, ...spans.map(([left]) => -left)))
  const right = Math.max(figure.width, ...spans.map(([, end]) => end + shift))
  if (shift === 0 && right === figure.width) {
    return figure
  }
  return {
    ...figure,
    width: Math.ceil(right),
    boxes: figure.boxes.map((box) => ({ ...box, x: box.x + shift })),
    frames: figure.frames.map((frame) => ({ ...frame, x: frame.x + shift })),
    paths: figure.paths.map((path) => ({
      ...path,
      points: path.points.map(([x, y]) => [x + shift, y] as const),
      labelX: path.labelX + shift,
    })),
  }
}

/** ラベルの行ごとの左端と右端の見積もり。 */
function labelSpans(path: FoldPath): readonly (readonly [number, number])[] {
  return path.label.map((line) => {
    const width = textWidth(line, EDGE_FONT_SIZE)
    const left =
      path.labelAnchor === "start"
        ? path.labelX
        : path.labelAnchor === "end"
          ? path.labelX - width
          : path.labelX - width / 2
    return [left, left + width] as const
  })
}
