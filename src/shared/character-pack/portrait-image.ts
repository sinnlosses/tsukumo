// 画面から届いた立ち絵1枚（data URL を JSON に載せて WebSocket のコマンドで渡す）の検証と、書き込む先のファイル名。
// 中身が宣言した形式と合うかまで見る（`Buffer` にして書くのは書き込む側）。
//
// 受け付ける種類は `.svg` / `.png` / `.gif` の3つだけ。
// `portraitImageMimeType` はほかのラスタ形式も知っているが、書き込む経路では外から届いたものをそのままディスクに置くので、allowlist をこの3つに絞る。

import { maxImageDataUrlLength, parseImageDataUrl } from "../utils/image-data-url.ts"
import type { Expression } from "./expression.ts"

/** 画面から受け取れる立ち絵の形式。ファイル名の拡張子にもそのまま使う。 */
export type PortraitFormat = "svg" | "png" | "gif"

/** 立ち絵1枚（デコード後）の上限。 */
export const MAX_PORTRAIT_BYTES = 2 * 1024 * 1024

/** data URL の文字列の上限（{@link MAX_PORTRAIT_BYTES} を base64 の長さに直したもの）。 */
export const MAX_PORTRAIT_DATA_URL_LENGTH = maxImageDataUrlLength(MAX_PORTRAIT_BYTES)

/** 画面から届いた立ち絵1枚。`base64` は data URL の `,` より後ろ（そのままの文字列）。 */
export type PortraitImage = {
  readonly format: PortraitFormat
  readonly base64: string
}

/**
 * data URL を立ち絵1枚として読む。読めない・受け付けない種類・大きすぎる・中身が種類と合わないときは undefined
 * （呼び出し側は定型文の `error` を返すだけで、届いた値を理由に混ぜない）。
 */
export function parsePortraitImage(dataUrl: string): PortraitImage | undefined {
  const image = parseImageDataUrl(dataUrl, MAX_PORTRAIT_BYTES)
  // `atob` は長さが 4 の倍数でない base64 で例外を投げる。
  if (image === undefined || image.base64.length % 4 !== 0) {
    return undefined
  }

  const format = PORTRAIT_FORMAT_BY_MEDIA_TYPE[image.mediaType]
  return format === undefined || !CONTENT_MATCHES_FORMAT[format](atob(image.base64))
    ? undefined
    : { format, base64: image.base64 }
}

/**
 * 書き込む先のファイル名。表情の名前から組み立てるので、外から届いた文字列がパスの一部にならない。
 * 同じ表情を差し替えたときは同じ名前を上書きする。
 */
export function portraitFileName(expression: Expression, format: PortraitFormat): string {
  return `${expression}.${format}`
}

const PORTRAIT_FORMAT_BY_MEDIA_TYPE: Readonly<Record<string, PortraitFormat>> = {
  "image/svg+xml": "svg",
  "image/png": "png",
  "image/gif": "gif",
}

// `content` は `atob` の結果で、1字が1バイト。
// svg の `<svg` は XML 宣言・コメント・DOCTYPE の後ろに来るので、先頭の固定長でなく全体から探す。
const CONTENT_MATCHES_FORMAT = {
  svg: (content) => SVG_HEAD.test(content) && content.includes("<svg"),
  png: (content) => content.startsWith("\x89PNG\r\n\x1a\n"),
  gif: (content) => content.startsWith("GIF87a") || content.startsWith("GIF89a"),
} satisfies Record<PortraitFormat, (content: string) => boolean>

const SVG_HEAD = /^(?:\xEF\xBB\xBF)?[ \t\r\n]*</u
