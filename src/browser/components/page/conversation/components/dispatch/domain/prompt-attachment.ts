// 貼り付け・ドロップ・ファイルを選ぶウィンドウで届いたファイルを、依頼に添える画像（`PromptImage`）か文書（`PromptDocument`）にする。
//
// 種類は拡張子でも `File.type` でもなく中身で決める（画像だけは `File.type` の4種）。PDF は先頭が `%PDF-`、テキストは UTF-8 として厳密に読めて NUL を含まないもの。
// 画像のコピーを作るのは「原寸を手放しても依頼の記録が読める」ためで、押して拡大する面は作らない。文書は記録に名前・種類・大きさしか残らない。
//
// 読めなかった1件は例外を投げずに unreadable として返し、添えずに落とした分は理由ごとに数えて入力欄のそばの1行で知らせる。

import { MAX_PROMPT_ATTACHMENTS } from "../../../../../../../shared/session-driver/prompt-attachment.ts"
import {
  isPromptDocumentName,
  MAX_PROMPT_TEXT_BYTES,
  PROMPT_DOCUMENT_FORMAT_LABEL,
  promptDocumentSchema,
  type PromptDocument,
} from "../../../../../../../shared/session-driver/prompt-document.ts"
import {
  isPromptImageMediaType,
  MAX_PROMPT_IMAGE_BYTES,
  parsePromptImage,
  type PromptImage,
} from "../../../../../../../shared/session-driver/prompt-image.ts"
import { byteLength } from "../../../../../../../shared/utils/byte-length.ts"
import { readDataUrl } from "../../../../../../utils/data-url.ts"
import { shrinkToThumbnail } from "../../../domain/prompt-image-thumbnail.ts"

/** 画像以外（PDF・テキスト）を読む候補にする大きさの上限。PDF の上限と同じで、テキストの上限はスキーマが読んだあとに確かめる。 */
const MAX_DOCUMENT_CANDIDATE_BYTES = 5 * 1024 * 1024

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d] as const

/** 添えずに落とした分の、理由ごとの件数。 */
export type PromptAttachmentDrop = {
  /** 札が {@link MAX_PROMPT_ATTACHMENTS} まで埋まって添えなかった件数。 */
  readonly overLimit: number
  /** 大きすぎた件数。 */
  readonly tooLarge: number
  /** 中身が空だった件数。 */
  readonly empty: number
  /** 画像・PDF・UTF-8 のテキストのどれでもなかった件数。 */
  readonly unsupported: number
  /** 壊れていて読めなかった件数。 */
  readonly broken: number
  /** 同じファイルを添えていた件数。 */
  readonly duplicate: number
}

const NO_DROP = {
  overLimit: 0,
  tooLarge: 0,
  empty: 0,
  unsupported: 0,
  broken: 0,
  duplicate: 0,
} as const satisfies PromptAttachmentDrop

/** 読めなかった理由（件数の上限と同じファイルは読んだあとに決まるので含まない）。 */
type UnreadableReason = "tooLarge" | "empty" | "unsupported" | "broken"

/** 札の並び（画像 → 文書）と、直前の取り込みで落とした分（落とした分があるときだけ持つ）。 */
export type PromptAttachmentTray = {
  readonly images: readonly PromptImage[]
  readonly documents: readonly PromptDocument[]
  readonly drop?: PromptAttachmentDrop
}

/** ファイル1つを読んだ結果。 */
export type PromptAttachmentReading =
  | { readonly kind: "image"; readonly image: PromptImage }
  | { readonly kind: "document"; readonly document: PromptDocument }
  | { readonly kind: "unreadable"; readonly reason: UnreadableReason }

/** 届いたファイルを読む前に、読む候補と読めない分へ分ける（空 → 大きさの順）。件数では切らない（読めない1件が枠を使って収まる1件を押し出さないため）。 */
export function sortPromptAttachmentFiles(files: readonly File[]): {
  readonly candidates: readonly File[]
  readonly drop: PromptAttachmentDrop
} {
  const candidates: File[] = []
  let empty = 0
  let tooLarge = 0
  for (const file of files) {
    const limit = isPromptImageMediaType(file.type)
      ? MAX_PROMPT_IMAGE_BYTES
      : MAX_DOCUMENT_CANDIDATE_BYTES
    if (file.size === 0) {
      empty += 1
    } else if (file.size > limit) {
      tooLarge += 1
    } else {
      candidates.push(file)
    }
  }
  return { candidates, drop: { ...NO_DROP, empty, tooLarge } }
}

/**
 * 読んだ結果を届いた順に札の空きへ入れ、入らない分と読めなかった分を `drop` に足す。
 * 落とした件数が0なら `drop` を持たない。
 */
export function admitPromptAttachments(
  tray: PromptAttachmentTray,
  read: readonly PromptAttachmentReading[],
  drop: PromptAttachmentDrop,
): PromptAttachmentTray {
  const images = [...tray.images]
  const documents = [...tray.documents]
  const counts: { -readonly [K in keyof PromptAttachmentDrop]: number } = { ...drop }
  const held = new Set([
    ...images.map((image) => promptAttachmentKey({ kind: "image", image })),
    ...documents.map((document) => promptAttachmentKey({ kind: "document", document })),
  ])
  for (const reading of read) {
    if (reading.kind === "unreadable") {
      counts[reading.reason] += 1
      continue
    }
    const key = promptAttachmentKey(reading)
    if (held.has(key)) {
      counts.duplicate += 1
    } else if (images.length + documents.length >= MAX_PROMPT_ATTACHMENTS) {
      counts.overLimit += 1
    } else {
      held.add(key)
      if (reading.kind === "image") {
        images.push(reading.image)
      } else {
        documents.push(reading.document)
      }
    }
  }
  return Object.values(counts).every((count) => count === 0)
    ? { images, documents }
    : { images, documents, drop: counts }
}

/**
 * 同じファイルかを決める鍵。画像は原寸の data URL、PDF は data と名前、テキストは名前と本文。
 * 読めなかった結果には鍵が無い。
 */
export function promptAttachmentKey(
  reading: Exclude<PromptAttachmentReading, { readonly kind: "unreadable" }>,
): string {
  if (reading.kind === "image") {
    return `image\0${reading.image.full}`
  }
  const { document } = reading
  return document.format === "pdf"
    ? `pdf\0${document.name}\0${document.data}`
    : `text\0${document.name}\0${document.text}`
}

/** 落とした理由の表。並びが知らせの並びで、`single` は理由が1つのときの文、`listed` は並べるときの語。 */
const DROP_REASON_WORDS: readonly {
  readonly key: keyof PromptAttachmentDrop
  readonly single: string
  readonly listed: string
}[] = [
  {
    key: "overLimit",
    single: `添付は${String(MAX_PROMPT_ATTACHMENTS)}件まで`,
    listed: `${String(MAX_PROMPT_ATTACHMENTS)}件を超えた`,
  },
  { key: "tooLarge", single: "大きすぎる", listed: "大きすぎる" },
  { key: "empty", single: "中身が空", listed: "中身が空" },
  {
    key: "unsupported",
    single: "画像・PDF・UTF-8 のテキストのどれでもない",
    listed: "受け付けない種類",
  },
  { key: "broken", single: "壊れていて読めない", listed: "壊れていて読めない" },
  { key: "duplicate", single: "同じファイルを添えている", listed: "同じファイル" },
]

/** 落とした分を知らせる1行。理由が1つなら単独の文、2つ以上なら「語 a件」を並べる。 */
export function promptAttachmentDropText(drop: PromptAttachmentDrop): string {
  const reasons = DROP_REASON_WORDS.filter(({ key }) => drop[key] > 0)
  const total = reasons.reduce((sum, { key }) => sum + drop[key], 0)
  const [only] = reasons
  const detail =
    reasons.length === 1 && only !== undefined
      ? only.single
      : reasons.map(({ key, listed }) => `${listed} ${String(drop[key])}件`).join("・")
  return `${String(total)}件は添えていません（${detail}）`
}

/** ファイル1つを画像・PDF・テキストのどれかにする。どれでもない・大きすぎる・読めないときは unreadable（その1件だけを諦める）。 */
export async function readPromptAttachment(file: File): Promise<PromptAttachmentReading> {
  if (isPromptImageMediaType(file.type)) {
    return readImage(file)
  }
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await file.arrayBuffer())
  } catch {
    // フォルダなど中身を読み出せない File は NotFoundError で reject する。想定した入力なので、その1件を読めない扱いにする
    return unreadable("broken")
  }
  if (PDF_SIGNATURE.every((byte, at) => bytes[at] === byte)) {
    return readPdf(file)
  }
  return readText(file, bytes)
}

async function readImage(file: File): Promise<PromptAttachmentReading> {
  const full = await readDataUrl(file)
  if (full === undefined || parsePromptImage(full) === undefined) {
    return unreadable("broken")
  }

  const thumbnail = await shrinkToThumbnail(full)
  return thumbnail === undefined
    ? unreadable("broken")
    : { kind: "image", image: { full, thumbnail } }
}

async function readPdf(file: File): Promise<PromptAttachmentReading> {
  const url = await readDataUrl(file)
  if (url === undefined) {
    return unreadable("broken")
  }
  const data = `data:application/pdf;base64,${url.slice(url.indexOf(",") + 1)}`
  return acceptDocument({ format: "pdf", name: documentName(file, "pdf"), data })
}

function readText(file: File, bytes: Uint8Array): PromptAttachmentReading {
  let text: string
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    // UTF-8 として読めないのは想定した入力で、その1件を読めない扱いにして知らせの数に入れる
    return unreadable("unsupported")
  }
  if (text.includes("\0")) {
    return unreadable("unsupported")
  }
  if (byteLength(text) > MAX_PROMPT_TEXT_BYTES) {
    return unreadable("tooLarge")
  }
  return acceptDocument({ format: "text", name: documentName(file, "text"), text })
}

function acceptDocument(candidate: unknown): PromptAttachmentReading {
  const parsed = promptDocumentSchema.safeParse(candidate)
  return parsed.success ? { kind: "document", document: parsed.data } : unreadable("broken")
}

function documentName(file: File, format: PromptDocument["format"]): string {
  return isPromptDocumentName(file.name) ? file.name : PROMPT_DOCUMENT_FORMAT_LABEL[format]
}

function unreadable(reason: UnreadableReason): PromptAttachmentReading {
  return { kind: "unreadable", reason }
}
