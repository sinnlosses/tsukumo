// 依頼に添える画像。画面から届くのは data URL で、ここは検証だけを持ちバイト列には触らない。
//
// 立ち絵のスキーマを使い回さない。
// 立ち絵は `.svg` を受け付けるが、あちらは画面に描くだけでモデルへは渡らない。
// こちらの形式は tsukumo の都合ではなく API の天井で、`Base64ImageSource.media_type` が取る4つ（png / jpeg / gif / webp）しか渡せない。
//
// 原寸とコピーは別の寿命を持つ。
// 原寸（`PromptImage.full`）はブラウザのメモリ → WebSocket の1フレーム → サーバのメモリ → SDK の子プロセス、と流れ、サーバのメモリでは直近の数枚だけが棚に残る（棚はディスクに書かない。雑談の画像だけは会話のアーカイブが別に書く）。
// 記録（`SessionState`）に載るのはコピー（`PromptImage.thumbnail`）と、格納先の原寸を指す id だけ（`RecordedPromptImage`）。
// 起こし直すと棚は空から始まり、続きからの復元が transcript に残った原寸を棚へ置き直す（ディスクには書かない）。
// 上限が2つあるのはそのためで、コピーのほうが桁違いに小さい。

import { z } from "zod"

import { maxImageDataUrlLength, parseImageDataUrl } from "../utils/image-data-url.ts"

/**
 * 受け付ける形式（メディアタイプ）。API の天井そのもので、`Base64ImageSource.media_type` がこの4つしか取らない。
 * SDK の型と同じ値であることは、駆動が内容ブロックを組み立てるところで tsc が確かめる。
 */
const PROMPT_IMAGE_MEDIA_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const

export type PromptImageMediaType = (typeof PROMPT_IMAGE_MEDIA_TYPES)[number]

/** 画像をファイルに書くときの拡張子。 */
export const PROMPT_IMAGE_EXTENSIONS = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
} as const satisfies Record<PromptImageMediaType, string>

/** 画像1枚（デコード後）の上限。API の天井（base64 で1枚 10 MB）の内側で、利用者が貼るスクリーンショットが収まる幅を取る。 */
export const MAX_PROMPT_IMAGE_BYTES = 5 * 1024 * 1024

/** 原寸の data URL の文字列の上限（{@link MAX_PROMPT_IMAGE_BYTES} を base64 の長さに直したもの）。 */
export const MAX_PROMPT_IMAGE_DATA_URL_LENGTH = maxImageDataUrlLength(MAX_PROMPT_IMAGE_BYTES)

/**
 * コピー1枚（デコード後）の上限。
 * 記録に残り続けるのはコピーだけなので、原寸とは別に、桁の違う小さな値で切る（雑談の 100 ターンぶん登録しても記録の大きさが暴れない）。
 * 縮めるのはブラウザ側で、サーバは加工しない。
 */
const MAX_PROMPT_IMAGE_THUMBNAIL_BYTES = 256 * 1024

/** コピーの data URL の文字列の上限。 */
export const MAX_PROMPT_IMAGE_THUMBNAIL_DATA_URL_LENGTH = maxImageDataUrlLength(
  MAX_PROMPT_IMAGE_THUMBNAIL_BYTES,
)

/**
 * 依頼に添える画像1枚。原寸とコピーの対で、対のまま `prompt` コマンドに乗る。
 * ここから先で2つは別々の道へ分かれる（原寸はモデルと棚へ、コピーは記録へ）。
 */
export type PromptImage = {
  /** 原寸の data URL。モデルへ渡し、あとは棚が直近ぶんだけメモリで持つ。 */
  readonly full: string
  /** コピー（縮めた絵）の data URL。記録（`SessionState`）に絵として残るのはこちらだけ。 */
  readonly thumbnail: string
}

/**
 * 記録に載る1枚。格納先の原寸を指す id を持ち、原寸そのものは載らない（`hello` は接続のたびに状態を丸ごと送るので、原寸を載せると数 MiB × 枚数になる）。
 * id が指す原寸は格納先から消えていることがある（そのときは {@link PROMPT_IMAGE_PATH_PREFIX} が 404 を返す）。
 *
 * - `sent`: 送ったときにブラウザが作ったコピーを持つ
 * - `restored`: 続きからの復元で transcript から棚へ置き直した1枚。コピーは持たず、ブラウザが格納先の原寸から作り直す（サーバは画像を加工しない）
 */
export type RecordedPromptImage =
  | {
      readonly kind: "sent"
      /** 格納先の原寸を指す id（{@link promptImageIdSchema}）。 */
      readonly id: string
      /** コピーの data URL。 */
      readonly thumbnail: string
    }
  | {
      readonly kind: "restored"
      /** 格納先の原寸を指す id（{@link promptImageIdSchema}）。 */
      readonly id: string
    }

/**
 * 格納先の原寸を配る経路の接頭辞（`GET /prompt-image/<id>?t=<起動トークン>`）。
 * 起動トークンが要る経路で、WebSocket のフレームには原寸を載せない（押したときだけ取りに行く）。
 */
export const PROMPT_IMAGE_PATH_PREFIX = "/prompt-image/"

/** 原寸を指す id の形。推測できない値（`crypto.randomUUID()`）にしてあり、経路で受けた値もこれで確かめてから棚を引く。 */
export const promptImageIdSchema = z.uuid()

/** 原寸1枚の経路（起動トークンは付けない。付けるのは取りに行く側）。 */
export function promptImagePath(id: string): string {
  return `${PROMPT_IMAGE_PATH_PREFIX}${encodeURIComponent(id)}`
}

/** 読めた画像1枚。`base64` は data URL の `,` より後ろ（そのままの文字列）。 */
export type PromptImageSource = {
  readonly mediaType: PromptImageMediaType
  readonly base64: string
}

/**
 * data URL を原寸の画像1枚として読む。読めない・受け付けない種類・大きすぎるときは undefined。
 * 呼び出し側は定型文の `error` を返すだけで、届いた値を理由に混ぜない。
 */
export function parsePromptImage(dataUrl: string): PromptImageSource | undefined {
  return toPromptImageSource(dataUrl, MAX_PROMPT_IMAGE_BYTES)
}

/** data URL をコピーの画像1枚として読む。形式の表は原寸と同じで、上限だけが違う（{@link MAX_PROMPT_IMAGE_THUMBNAIL_BYTES}）。 */
export function parsePromptImageThumbnail(dataUrl: string): PromptImageSource | undefined {
  return toPromptImageSource(dataUrl, MAX_PROMPT_IMAGE_THUMBNAIL_BYTES)
}

/** 外から届いた文字列が {@link PROMPT_IMAGE_MEDIA_TYPES} のいずれかか（`File.type` の検査に使う）。 */
export function isPromptImageMediaType(value: string): value is PromptImageMediaType {
  return PROMPT_IMAGE_MEDIA_TYPES.some((mediaType) => mediaType === value)
}

function toPromptImageSource(dataUrl: string, maxBytes: number): PromptImageSource | undefined {
  const image = parseImageDataUrl(dataUrl, maxBytes)
  if (image === undefined) {
    return undefined
  }
  return isPromptImageMediaType(image.mediaType)
    ? { mediaType: image.mediaType, base64: image.base64 }
    : undefined
}
