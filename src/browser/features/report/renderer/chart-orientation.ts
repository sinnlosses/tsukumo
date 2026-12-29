// 縦の棒グラフを、値の字と項目名が収まらない幅では横棒で描くための、向きの決め方。

import { z } from "zod"

import { hasCrowdedBarText } from "./chart-direct-label.ts"
import { withOffScreenCanvas, withStillChart } from "./chart-off-screen.ts"

const verticalBarSchema = z.looseObject({
  tsukumo: z.object({
    height: z.number(),
    horizontal: z.object({ options: z.record(z.string(), z.unknown()), height: z.number() }),
  }),
})

/** `fixed` は幅で向きが変わらない図。`height` は選んだ向きの入れ物の高さ。 */
export type ChartOrientation =
  | { readonly kind: "fixed"; readonly config: unknown }
  | {
      readonly kind: "vertical" | "horizontal"
      readonly config: unknown
      readonly height: number
    }

/**
 * 幅 `width` で描く向きを決め、その向きの設定を返す。Chart.js の読み込みと `themeChart` のあとに呼ぶ。
 * 字の幅と棒の位置は Chart.js が決めるので、見えない入れ物に縦で1回描いて確かめる。幅が 0（閉じた畳みの中）なら縦。
 */
export function chartOrientationAt(
  element: HTMLElement,
  config: unknown,
  width: number,
): ChartOrientation {
  const parsed = verticalBarSchema.safeParse(config)
  if (!parsed.success) {
    return { kind: "fixed", config }
  }
  const { height, horizontal } = parsed.data.tsukumo
  // 系列の色と Chart.js の監視が data に書き込まれるので、確かめる図には写しを渡す
  const crowded =
    width > 0 &&
    withOffScreenCanvas(element, { width, height, light: false }, (canvas) =>
      withStillChart(canvas, structuredClone(config), hasCrowdedBarText),
    )
  return crowded
    ? {
        kind: "horizontal",
        config: { ...parsed.data, options: horizontal.options },
        height: horizontal.height,
      }
    : { kind: "vertical", config, height }
}
