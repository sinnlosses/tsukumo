// `image` の塊の画像を配る経路の形。サーバの配り口と、描く側の許可リスト・部品が同じ形を読む。
//
// 経路は `report` の呼び出しの id と、塊に書かれたままのパスの組で棚を引く鍵で、ファイルの場所を読ませる口ではない。

/** `GET /report-image/<toolUseId>/<path>?t=<起動トークン>` の接頭辞。 */
export const REPORT_IMAGE_PATH_PREFIX = "/report-image/"

/** 許可リストが `img` の `src` に通す値。接頭辞で始まる値だけに当たる。 */
export const REPORT_IMAGE_SRC_PATTERN = /^\/report-image\//

/** 画像に対する%で持つ、変わった場所の枠。 */
export type ImageRegion = {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/** サーバが格納先に置いた画像の、書かれたままのパスと画素の幅・高さ。 */
export type ReportImageSize = {
  readonly path: string
  readonly width: number
  readonly height: number
}

/**
 * 画像を出せない原因。
 * `missing` は指したファイルが無い、`unreadable` はあっても画像として読めない（形式・大きさ・権限）、
 * `released` は tsukumo が手放した（起こし直し・格納先の上限・後から書き換わったファイル）。
 */
export type UnshelvedImageCause = "missing" | "unreadable" | "released"

/** 格納先に置けなかった画像の、書かれたままのパスと原因。 */
export type UnshelvedImage = {
  readonly path: string
  readonly cause: UnshelvedImageCause
}

/** 許可リストが `img` の `width`・`height` に通す値。 */
export const REPORT_IMAGE_SIZE_PATTERN = /^[1-9]\d{0,5}$/

/**
 * 許可リストが `img` の `data-change-region` に通す値。`left,top,width,height` の非負の10進。
 * 属性は会話の画面の4領域が名乗る `data-region` とは別の名前にする。
 */
export const IMAGE_REGION_PATTERN = /^\d+(?:\.\d+)?(?:,\d+(?:\.\d+)?){3}$/

/** 枠を `data-change-region` の値に書き出す。小数は4桁で丸める。 */
export function formatImageRegion(region: ImageRegion): string {
  return [region.left, region.top, region.width, region.height]
    .map((value) => String(Number(value.toFixed(4))))
    .join(",")
}

/** `data-change-region` の値を枠に読む。形が崩れていれば undefined。 */
export function parseImageRegion(value: unknown): ImageRegion | undefined {
  if (typeof value !== "string" || !IMAGE_REGION_PATTERN.test(value)) {
    return undefined
  }
  const [left, top, width, height] = value.split(",").map(Number)
  return left === undefined || top === undefined || width === undefined || height === undefined
    ? undefined
    : { left, top, width, height }
}

/** 経路のパスの部分の長さの上限（デコードした後）。 */
const MAX_REPORT_IMAGE_ROUTE_PATH_LENGTH = 1024

const PATH_SAFE_TOOL_USE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/

/** `toolUseId` を、画像の経路と最終レポートの保存先のパスに組んでよいか。 */
export function isPathSafeToolUseId(toolUseId: string): boolean {
  return PATH_SAFE_TOOL_USE_ID_PATTERN.test(toolUseId)
}

/** スキームか `//` で始まる行き先（外部の URL・`data:`）。 */
const NOT_LOCAL_URL = /^(?:[A-Za-z][A-Za-z0-9+.-]*:|\/\/)/

/**
 * 質問の preview の Markdown の画像の行き先のうち、格納先から引くもの（手元のファイルのパス）か。
 * サーバが格納先に置くパスを拾うときと、ブラウザが `src` を棚の経路に替えるときの両方がこれで決める。
 */
export function isShelvedImageUrl(url: string): boolean {
  return url !== "" && !NOT_LOCAL_URL.test(url)
}

/** 1枚の経路（起動トークンは付けない。付けるのは取りに行く側）。 */
export function reportImagePath(toolUseId: string, path: string): string {
  return `${REPORT_IMAGE_PATH_PREFIX}${encodeURIComponent(toolUseId)}/${encodeURIComponent(path)}`
}

/** 接頭辞より後ろを鍵の組に読む。形が崩れていれば undefined（配る側が 404 にする）。 */
export function readReportImageRoute(
  rest: string,
): { readonly toolUseId: string; readonly path: string } | undefined {
  const slash = rest.indexOf("/")
  if (slash < 0) {
    return undefined
  }
  const toolUseId = rest.slice(0, slash)
  const path = decodedRoutePart(rest.slice(slash + 1))
  if (!isPathSafeToolUseId(toolUseId) || path === undefined) {
    return undefined
  }
  return path === "" || path.length > MAX_REPORT_IMAGE_ROUTE_PATH_LENGTH
    ? undefined
    : { toolUseId, path }
}

function decodedRoutePart(encoded: string): string | undefined {
  try {
    return decodeURIComponent(encoded)
  } catch {
    // 壊れた `%` の並びは経路の一部として読めない
    return undefined
  }
}
