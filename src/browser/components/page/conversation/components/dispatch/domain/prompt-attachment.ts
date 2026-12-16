// 貼り付け・ドロップ・ファイルを選ぶウィンドウで届いたファイルを、依頼に添える画像（`PromptImage`）か文書（`PromptDocument`）にする。
//
// 種類は拡張子でも `File.type` でもなく中身で決める（画像だけは `File.type` の4種）。PDF は先頭が `%PDF-`、テキストは UTF-8 として厳密に読めて NUL を含まないもの。
// 画像のコピーを作るのは「原寸を手放しても依頼の記録が読める」ためで、押して拡大する面は作らない。文書は記録に名前・種類・大きさしか残らない。
//
// 読めなかった1件は例外を投げずに unreadable として返し、添えずに落とした分は理由ごとに数えて入力欄のそばの1行で知らせる。

import { MAX_PROMPT_ATTACHMENTS } from "../../../../../../../shared/session-driver/prompt-attachment.ts"
import {
  isPromptDocumentName,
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
import { readDataUrl } from "../../../../../../utils/data-url.ts"
import { shrinkToThumbnail } from "../../../domain/prompt-image-thumbnail.ts"

/** 画像以外（PDF・テキスト）を読む候補にする大きさの上限。PDF の上限と同じで、テキストの上限はスキーマが読んだあとに確かめる。 */
const MAX_DOCUMENT_CANDIDATE_BYTES = 5 * 1024 * 1024

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d] as const

/** 添えずに落とした分の、理由ごとの件数。 */
export type PromptAttachmentDrop = {
  /** 札が {@link MAX_PROMPT_ATTACHMENTS} まで埋まって添えなかった件数。 */
  readonly overLimit: number
  /** 受け付けない種類・大きすぎる・壊れていて読めなかった件数。 */
  readonly unreadable: number
}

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
  | { readonly kind: "unreadable" }

/** 届いたファイルを読む前に、読む候補と読めない分へ分ける。件数では切らない（読めない1件が枠を使って収まる1件を押し出さないため）。 */
export function sortPromptAttachmentFiles(files: readonly File[]): {
  readonly candidates: readonly File[]
  readonly drop: PromptAttachmentDrop
} {
  const candidates = files.filter((file) =>
    isPromptImageMediaType(file.type)
      ? file.size <= MAX_PROMPT_IMAGE_BYTES
      : file.size <= MAX_DOCUMENT_CANDIDATE_BYTES,
  )
  return { candidates, drop: { overLimit: 0, unreadable: files.length - candidates.length } }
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
  let overLimit = drop.overLimit
  let unreadable = drop.unreadable
  for (const reading of read) {
    if (reading.kind === "unreadable") {
      unreadable += 1
    } else if (images.length + documents.length >= MAX_PROMPT_ATTACHMENTS) {
      overLimit += 1
    } else if (reading.kind === "image") {
      images.push(reading.image)
    } else {
      documents.push(reading.document)
    }
  }
  return overLimit + unreadable === 0
    ? { images, documents }
    : { images, documents, drop: { overLimit, unreadable } }
}

/** 落とした分を知らせる1行。 */
export function promptAttachmentDropText(drop: PromptAttachmentDrop): string {
  const total = drop.overLimit + drop.unreadable
  const reason =
    drop.unreadable === 0
      ? `添付は${String(MAX_PROMPT_ATTACHMENTS)}件まで`
      : drop.overLimit === 0
        ? "読めない種類か大きすぎる"
        : `${String(MAX_PROMPT_ATTACHMENTS)}件を超えた${String(drop.overLimit)}件・読めない${String(drop.unreadable)}件`
  return `${String(total)}件は添えていません（${reason}）`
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
    return UNREADABLE
  }
  if (PDF_SIGNATURE.every((byte, at) => bytes[at] === byte)) {
    return readPdf(file)
  }
  return readText(file, bytes)
}

async function readImage(file: File): Promise<PromptAttachmentReading> {
  const full = await readDataUrl(file)
  if (full === undefined || parsePromptImage(full) === undefined) {
    return UNREADABLE
  }

  const thumbnail = await shrinkToThumbnail(full)
  return thumbnail === undefined ? UNREADABLE : { kind: "image", image: { full, thumbnail } }
}

async function readPdf(file: File): Promise<PromptAttachmentReading> {
  const url = await readDataUrl(file)
  if (url === undefined) {
    return UNREADABLE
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
    return UNREADABLE
  }
  return acceptDocument({ format: "text", name: documentName(file, "text"), text })
}

function acceptDocument(candidate: unknown): PromptAttachmentReading {
  const parsed = promptDocumentSchema.safeParse(candidate)
  return parsed.success ? { kind: "document", document: parsed.data } : UNREADABLE
}

function documentName(file: File, format: PromptDocument["format"]): string {
  return isPromptDocumentName(file.name) ? file.name : PROMPT_DOCUMENT_FORMAT_LABEL[format]
}

const UNREADABLE = { kind: "unreadable" } as const satisfies PromptAttachmentReading
