// 依頼に添えた画像のコピー（縮めた絵）を作る。
//
// 縮めるのはここ（ブラウザ側）だけで、サーバは画像を加工しない。

import { parsePromptImageThumbnail } from "../../../../../shared/session-driver/prompt-image.ts"
import { thumbnailEdgeSteps } from "./thumbnail-edge-step-list.ts"

/** コピーの形式。受け付ける4つのうち、同じ絵をいちばん小さく持てるもの。 */
const THUMBNAIL_MEDIA_TYPE = "image/webp"

/**
 * WebP を書き出せないブラウザ（WebKit）でのコピーの形式。
 * WebKit は WebP を頼まれると PNG を返し、品質の指定が効かないので、字の多い絵が上限を超えたまま縮まない。
 */
const FALLBACK_THUMBNAIL_MEDIA_TYPE = "image/jpeg"

/** JPEG は透明を持てないので、透けた所をこの色で埋める（埋めないと黒になる）。 */
const FALLBACK_BACKGROUND = "#ffffff"

/** 書き出す品質を高いほうから試す順。字の多い絵が上限（`MAX_PROMPT_IMAGE_THUMBNAIL_BYTES`）を超えたら1段ずつ下げる。 */
const THUMBNAIL_QUALITIES = [0.9, 0.8, 0.6, 0.4] as const

/**
 * 原寸（data URL か、格納先の原寸を配る経路の URL）からコピーを作る。
 * 長いほうの辺を 1280px から、上限（`MAX_PROMPT_IMAGE_THUMBNAIL_BYTES`）に収まるまで {@link thumbnailEdgeSteps} の順に縮め、収まった最初の1枚を返す（読めない・どの段でも収まらなければ undefined）。
 */
export async function shrinkToThumbnail(full: string): Promise<string | undefined> {
  const decoded = await decodeImage(full)
  if (decoded === undefined) {
    return undefined
  }

  const longestEdge = Math.max(decoded.naturalWidth, decoded.naturalHeight)
  if (longestEdge === 0) {
    return undefined
  }

  for (const edge of thumbnailEdgeSteps(longestEdge)) {
    const encoded = encodeAtEdge(decoded, longestEdge, edge)
    if (encoded.kind === "encoded") {
      return encoded.dataUrl
    }
    if (encoded.kind === "failed") {
      return undefined
    }
  }
  return undefined
}

/** 1つの長辺で書き出す。`failed` は canvas を使えず、段を替えても収まらないとき。 */
function encodeAtEdge(
  decoded: HTMLImageElement,
  longestEdge: number,
  edge: number,
): Encoded | { readonly kind: "failed" } {
  const scale = Math.min(1, edge / longestEdge)
  // oxlint-disable-next-line tsukumo/browser-domain-global -- 画像を canvas で縮める。DOM の描画が仕事の本体
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(decoded.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(decoded.naturalHeight * scale))

  const context = canvas.getContext("2d")
  if (context === null) {
    return { kind: "failed" }
  }
  context.imageSmoothingQuality = "high"
  context.drawImage(decoded, 0, 0, canvas.width, canvas.height)

  const preferred = encodeWithinLimit(canvas, THUMBNAIL_MEDIA_TYPE)
  if (preferred.kind !== "unsupported") {
    return preferred
  }

  // 描いた絵の後ろへ下地を敷く（描き直さない）。
  context.globalCompositeOperation = "destination-over"
  context.fillStyle = FALLBACK_BACKGROUND
  context.fillRect(0, 0, canvas.width, canvas.height)
  const fallback = encodeWithinLimit(canvas, FALLBACK_THUMBNAIL_MEDIA_TYPE)
  return fallback.kind === "encoded" ? fallback : { kind: "too-large" }
}

type Encoded =
  | { readonly kind: "encoded"; readonly dataUrl: string }
  | { readonly kind: "too-large" }
  /** ブラウザがその形式を書き出せず、別の形式（PNG）を返した。 */
  | { readonly kind: "unsupported" }

/** 品質を高いほうから下げて書き出し、上限に収まった最初の1枚を返す。 */
function encodeWithinLimit(canvas: HTMLCanvasElement, mediaType: string): Encoded {
  for (const quality of THUMBNAIL_QUALITIES) {
    const dataUrl = canvas.toDataURL(mediaType, quality)
    if (!dataUrl.startsWith(`data:${mediaType};`)) {
      return { kind: "unsupported" }
    }
    if (parsePromptImageThumbnail(dataUrl) !== undefined) {
      return { kind: "encoded", dataUrl }
    }
  }
  return { kind: "too-large" }
}

/** 画像を読み込んだ `<img>`。読めなければ undefined（例外にしない）。 */
function decodeImage(source: string): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    const image = new Image()
    image.addEventListener("load", () => {
      resolve(image)
    })
    image.addEventListener("error", () => {
      resolve(undefined)
    })
    image.src = source
  })
}
