// 依頼に添えた画像のコピーを、上限に収まるまで縮める長辺（px）の順。

/**
 * コピーの長いほうの辺（px）の最大。送ったあとのコピーは吹き出しの幅いっぱいに描くので、広い画面の吹き出し（約 600px）を2倍の画面で引き伸ばさない大きさにする。
 * 札にもコピーにも、この1枚をそのまま出す。
 */
const THUMBNAIL_MAX_EDGE_PX = 1280

/** 上限に収まらないときに、長辺を縮めて試し直す段（大きい順）。 */
const SMALLER_EDGE_STEPS = [1024, 800, 640, 512, 400, 320, 256] as const

/** 試す長辺の順。元の長辺が {@link THUMBNAIL_MAX_EDGE_PX} 以下ならその長辺から、元の長辺より小さい段だけを続ける。 */
export function thumbnailEdgeSteps(longestEdge: number): readonly number[] {
  return [
    Math.min(longestEdge, THUMBNAIL_MAX_EDGE_PX),
    ...SMALLER_EDGE_STEPS.filter((edge) => edge < longestEdge),
  ]
}
