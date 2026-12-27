// 依頼に添える文書（PDF とテキスト）。画面から届いた値の検証と、記録に載せる形を持つ。
//
// 形式は API の天井で、`document` ブロックの `Base64PDFSource` と `PlainTextSource` に載るものだけを受け付ける。
// 文書は格納先・原寸の経路・コピーを持たず、記録に載るのは名前・種類・大きさの3つだけ（`RecordedPromptDocument`）。
// 中身は claude の transcript にだけ残る。

import { z } from "zod"

import { byteLength } from "../utils/byte-length.ts"
import {
  decodedBase64Length,
  maxImageDataUrlLength,
  parseImageDataUrl,
} from "../utils/image-data-url.ts"

/** PDF 1件（デコード後）の上限。画像1枚と同じ枠に収め、1件の依頼の最悪値を画像2枚のときのままにする。 */
export const MAX_PROMPT_PDF_BYTES = 5 * 1024 * 1024

/** テキスト1件（UTF-8 のバイト数）の上限。添付は transcript に残り、以後の毎ターンでコンテキストを占める。 */
export const MAX_PROMPT_TEXT_BYTES = 128 * 1024

/** ファイル名の上限。主要な OS のファイル名の上限に合わせる。 */
const MAX_PROMPT_DOCUMENT_NAME_LENGTH = 255

/** `%PDF-` と版の数字の頭を base64 にしたもの。デコードせずに PDF の署名を確かめる。 */
const PDF_BASE64_SIGNATURE = "JVBERi0"

const PDF_MEDIA_TYPE = "application/pdf"

const documentNameSchema = z.string().min(1).max(MAX_PROMPT_DOCUMENT_NAME_LENGTH)

/**
 * 依頼に添える文書1件。
 * PDF の `data` は `data:application/pdf;base64,...` の data URL、テキストの `text` は UTF-8 の文字列そのもの。
 * UTF-16 の長さは UTF-8 のバイト数以下なので、`max` で巨大な値を中身を見る前に切ってから数え直す。
 */
export const promptDocumentSchema = z.discriminatedUnion("format", [
  z
    .object({
      format: z.literal("pdf"),
      name: documentNameSchema,
      data: z.string().max(maxImageDataUrlLength(MAX_PROMPT_PDF_BYTES)).refine(isPromptPdf),
    })
    .readonly(),
  z
    .object({
      format: z.literal("text"),
      name: documentNameSchema,
      text: z
        .string()
        .min(1)
        .max(MAX_PROMPT_TEXT_BYTES)
        .refine((text) => !text.includes("\0") && byteLength(text) <= MAX_PROMPT_TEXT_BYTES),
    })
    .readonly(),
])

export type PromptDocument = z.infer<typeof promptDocumentSchema>

/** 記録に載る文書1件。中身は持たない。`bytes` は PDF がデコード後、テキストが UTF-8 のバイト数。 */
export type RecordedPromptDocument = {
  readonly format: PromptDocument["format"]
  readonly name: string
  readonly bytes: number
}

/** 種類の語。名前の読めない文書（復元で `title` が無い・使えない）の名前に使う。 */
export const PROMPT_DOCUMENT_FORMAT_LABEL = {
  pdf: "PDF",
  text: "テキスト",
} as const satisfies Record<PromptDocument["format"], string>

/** 文書1件を記録に載せる形へ落とす。中身を外すのはここだけ。 */
export function recordedPromptDocument(document: PromptDocument): RecordedPromptDocument {
  return {
    format: document.format,
    name: document.name,
    bytes:
      document.format === "pdf"
        ? decodedBase64Length(promptPdfBase64(document.data))
        : byteLength(document.text),
  }
}

/** PDF の data URL の base64 の部分（`,` より後ろ）。形は契約の境界で確かめてあるので、ここは切り出すだけ。 */
export function promptPdfBase64(dataUrl: string): string {
  return dataUrl.slice(dataUrl.indexOf(",") + 1)
}

/** 文書の名前として受け付ける値か（契約の `name` と同じ物差し）。 */
export function isPromptDocumentName(value: unknown): value is string {
  return documentNameSchema.safeParse(value).success
}

/** data URL が上限の内側の PDF として読めるか。 */
function isPromptPdf(dataUrl: string): boolean {
  const parsed = parseImageDataUrl(dataUrl, MAX_PROMPT_PDF_BYTES)
  return parsed?.mediaType === PDF_MEDIA_TYPE && parsed.base64.startsWith(PDF_BASE64_SIGNATURE)
}
