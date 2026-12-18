// 静止した背景の上の透ける面に敷く、事前にぼかした背景の絵の判断と画素の計算。
// 絵は器の背景（`.layout-ground::before`）と同じ敷き方（`cover`・`center bottom`）で窓の範囲を切り出し、
// 面の `backdrop-filter` と同じ `blur(--panel-blur) saturate(1.15)` を当てる。覆いは焼かず CSS で重ねる。

export type PixelSize = { readonly width: number; readonly height: number }
export type PixelRect = PixelSize & { readonly x: number; readonly y: number }

export type PanelBackdropInput = {
  /** 背景の素材の URL。絵の無いパックは無し。 */
  readonly image?: string
  /** パネルのぼかし（CSS px）。 */
  readonly blurPx: number
  /** 窓の大きさ（CSS px）。 */
  readonly viewport: PixelSize
}

/**
 * live は面を今の `backdrop-filter` で描く（ぼかし 0 は CSS が `backdrop-filter` ごと外す）。
 * plain は裏が地の一色なので、絵を作らずに `backdrop-filter` を外す。bake は事前にぼかした絵を作って敷く。
 */
export type PanelBackdropPlan =
  | { readonly kind: "live" }
  | { readonly kind: "plain" }
  | {
      readonly kind: "bake"
      readonly image: string
      readonly blurPx: number
      readonly viewport: PixelSize
    }

export type Pixels = {
  readonly width: number
  readonly height: number
  readonly data: Uint8ClampedArray
}

/** RGBA（アルファを掛けていない 0〜255）。丸めは受け取る側が行う。 */
export type BlurredPixels = {
  readonly width: number
  readonly height: number
  readonly data: Float32Array
}

/** 縮めた絵の上に残すぼかしの標準偏差（出力の画素）の目安。縮める率はこれで決まる。 */
const MIN_OUTPUT_SIGMA = 2

/**
 * 縮める率の下限。率 1 の絵は窓と同じ画素数になり、作るあいだの配列が窓の 16 倍のバイトを取る。
 * 率 2 の補間のぼけ（標準偏差 1）はぼかしの最小の刻み 1px と同じなので、下限を 2 にしても見え方は変わらない。
 */
const MIN_SHRINK = 2

const SATURATE = 1.15

/** Filter Effects の feColorMatrix type="saturate" の行列。行は出力の R・G・B。 */
const SATURATE_MATRIX = [
  [0.213 + 0.787 * SATURATE, 0.715 - 0.715 * SATURATE, 0.072 - 0.072 * SATURATE],
  [0.213 - 0.213 * SATURATE, 0.715 + 0.285 * SATURATE, 0.072 - 0.072 * SATURATE],
  [0.213 - 0.213 * SATURATE, 0.715 - 0.715 * SATURATE, 0.072 + 0.928 * SATURATE],
] as const

const BOX_PASSES = 3

export function planPanelBackdrop(input: PanelBackdropInput): PanelBackdropPlan {
  if (input.blurPx <= 0) {
    return { kind: "live" }
  }
  if (input.image === undefined) {
    return { kind: "plain" }
  }
  if (input.viewport.width < 1 || input.viewport.height < 1) {
    return { kind: "live" }
  }
  return { kind: "bake", image: input.image, blurPx: input.blurPx, viewport: input.viewport }
}

/**
 * 素材の大きさと窓から、器の背景と同じ切り出し（素材の画素）と、縮めた出力の大きさ、出力の画素でのぼかしの標準偏差を出す。
 * 縮めた絵はブラウザが窓へ引き伸ばすので、縮めと引き伸ばしの補間が足すぼけ（率の半分の標準偏差）を焼くぼかしから引く。
 */
export function bakeGeometry(
  source: PixelSize,
  viewport: PixelSize,
  blurPx: number,
): { readonly crop: PixelRect; readonly output: PixelSize; readonly sigma: number } {
  const scale = Math.max(viewport.width / source.width, viewport.height / source.height)
  const width = viewport.width / scale
  const height = viewport.height / scale
  const shrink = Math.max(MIN_SHRINK, Math.floor(blurPx / MIN_OUTPUT_SIGMA))
  return {
    crop: { x: (source.width - width) / 2, y: source.height - height, width, height },
    output: {
      width: Math.max(1, Math.round(viewport.width / shrink)),
      height: Math.max(1, Math.round(viewport.height / shrink)),
    },
    sigma: Math.sqrt(Math.max(0, blurPx ** 2 - shrink ** 2 / 4)) / shrink,
  }
}

/**
 * 箱ぼかしを3回重ねて標準偏差 sigma のガウスに近づけ、saturate(1.15) を当てる。
 * 箱は両端の1画素に分数の重みを持たせ、3回の分散の和を sigma² にそろえる。
 * 端は端の画素を延ばす。色はアルファを掛けた値でぼかし、返す前に割り戻す。
 * 画素ごとの繰り返しの中で配列や関数を作らない（WebKit では作った分だけ JS のヒープが広がったまま残る）。
 */
export function blurAndSaturate(pixels: Pixels, sigma: number): BlurredPixels {
  const { width, height } = pixels
  const values = new Float32Array(pixels.data)
  for (let index = 0; index < values.length; index += 4) {
    const alpha = (values[index + 3] ?? 0) / 255
    for (let channel = 0; channel < 3; channel += 1) {
      values[index + channel] = (values[index + channel] ?? 0) * alpha
    }
  }

  const variance = sigma ** 2 / BOX_PASSES
  const radius = Math.floor((Math.sqrt(1 + 12 * variance) - 1) / 2)
  const edge =
    ((2 * radius + 1) * (variance - (radius * (radius + 1)) / 3)) /
    (2 * ((radius + 1) ** 2 - variance))
  const weight = 2 * radius + 1 + 2 * edge
  const line = new Float32Array(Math.max(width, height))

  const blurLines = (count: number, length: number, along: number, across: number): void => {
    const at = (position: number): number => line[Math.min(Math.max(position, 0), length - 1)] ?? 0
    for (let lineIndex = 0; lineIndex < count; lineIndex += 1) {
      for (let channel = 0; channel < 4; channel += 1) {
        const start = lineIndex * across + channel
        for (let position = 0; position < length; position += 1) {
          line[position] = values[start + position * along] ?? 0
        }
        let sum = 0
        for (let position = -radius; position <= radius; position += 1) {
          sum += at(position)
        }
        for (let position = 0; position < length; position += 1) {
          values[start + position * along] =
            (sum + edge * (at(position - radius - 1) + at(position + radius + 1))) / weight
          sum += at(position + radius + 1) - at(position - radius)
        }
      }
    }
  }
  for (let pass = 0; pass < BOX_PASSES; pass += 1) {
    blurLines(height, width, 4, width * 4)
    blurLines(width, height, width * 4, 4)
  }

  const [toRed, toGreen, toBlue] = SATURATE_MATRIX
  for (let index = 0; index < values.length; index += 4) {
    const alpha = values[index + 3] ?? 0
    const unpremultiply = alpha > 0 ? 255 / alpha : 0
    const red = (values[index] ?? 0) * unpremultiply
    const green = (values[index + 1] ?? 0) * unpremultiply
    const blue = (values[index + 2] ?? 0) * unpremultiply
    values[index] = toRed[0] * red + toRed[1] * green + toRed[2] * blue
    values[index + 1] = toGreen[0] * red + toGreen[1] * green + toGreen[2] * blue
    values[index + 2] = toBlue[0] * red + toBlue[1] * green + toBlue[2] * blue
  }
  return { width, height, data: values }
}
