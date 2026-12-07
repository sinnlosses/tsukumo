// 貼り付け・ドロップ・ファイルを選ぶウィンドウで届いたファイルを、依頼に添える画像（`PromptImage`）にする。
//
// コピーを作るのは「原寸を手放しても依頼の記録が読める」ようにするためで、押して拡大する面は作らない（作ろうとしても開くものが無い）。
//
// 読めなかった1枚は例外を投げずに unreadable として返し、添えずに落とした分は理由ごとに数えて入力欄のそばの1行で知らせる。

import {
  isPromptImageMediaType,
  MAX_PROMPT_IMAGE_BYTES,
  MAX_PROMPT_IMAGES,
  parsePromptImage,
  type PromptImage,
} from "../../../../../../../shared/session-driver/prompt-image.ts"
import { readDataUrl } from "../../../../../../utils/data-url.ts"
import { shrinkToThumbnail } from "../../../domain/prompt-image-thumbnail.ts"

/** 添えずに落とした分の、理由ごとの件数。 */
export type PromptImageDrop = {
  /** 札が {@link MAX_PROMPT_IMAGES} まで埋まって添えなかった件数。 */
  readonly overLimit: number
  /** 受け付けない種類・5 MiB 超・壊れていて読めなかった件数。 */
  readonly unreadable: number
}

/** 札の並びと、直前の取り込みで落とした分（落とした分があるときだけ持つ）。 */
export type PromptImageTray = {
  readonly images: readonly PromptImage[]
  readonly drop?: PromptImageDrop
}

/** ファイル1つを読んだ結果。 */
export type PromptImageReading =
  | { readonly kind: "read"; readonly image: PromptImage }
  | { readonly kind: "unreadable" }

/** 届いたファイルを読む前に、読む候補と落とす分へ分ける。 */
export function sortPromptImageFiles(files: readonly File[]): {
  readonly candidates: readonly File[]
  readonly drop: PromptImageDrop
} {
  const admissible = files.filter(
    (file) => isPromptImageMediaType(file.type) && file.size <= MAX_PROMPT_IMAGE_BYTES,
  )
  const candidates = admissible.slice(0, MAX_PROMPT_IMAGES)
  return {
    candidates,
    drop: {
      overLimit: admissible.length - candidates.length,
      unreadable: files.length - admissible.length,
    },
  }
}

/**
 * 読んだ結果を届いた順に札の空きへ入れ、入らない分と読めなかった分を `drop` に足す。
 * 落とした件数が0なら `drop` を持たない。
 */
export function admitPromptImages(
  tray: PromptImageTray,
  read: readonly PromptImageReading[],
  drop: PromptImageDrop,
): PromptImageTray {
  const readable = read.flatMap((reading) => (reading.kind === "read" ? [reading.image] : []))
  const added = readable.slice(0, MAX_PROMPT_IMAGES - tray.images.length)
  const images = [...tray.images, ...added]
  const overLimit = drop.overLimit + readable.length - added.length
  const unreadable = drop.unreadable + read.length - readable.length
  return overLimit + unreadable === 0 ? { images } : { images, drop: { overLimit, unreadable } }
}

/** 落とした分を知らせる1行。 */
export function promptImageDropText(drop: PromptImageDrop): string {
  const total = drop.overLimit + drop.unreadable
  const reason =
    drop.unreadable === 0
      ? `画像は${String(MAX_PROMPT_IMAGES)}枚まで`
      : drop.overLimit === 0
        ? `読めない種類か ${String(MAX_PROMPT_IMAGE_BYTES / MIB)} MiB 超`
        : `${String(MAX_PROMPT_IMAGES)}枚を超えた${String(drop.overLimit)}件・読めない${String(drop.unreadable)}件`
  return `${String(total)}件は添えていません（${reason}）`
}

const MIB = 1024 * 1024

/**
 * 掴んで持ってきているものがファイルか。
 * `dragover` の時点では中身（`files`）がまだ読めないので、ここだけは種類の並び（`types`）で見る（受け取れるかどうかは落ちたあとに {@link sortPromptImageFiles} が決める）。
 */
export function carriesFiles(transfer?: DataTransfer): boolean {
  return transfer !== undefined && [...transfer.types].includes("Files")
}

/** ファイル1つを原寸とコピーの対にする。読めない・受け付けない種類・大きすぎるときは unreadable（その1枚だけを諦める）。 */
export async function readPromptImage(file: File): Promise<PromptImageReading> {
  if (!isPromptImageMediaType(file.type)) {
    return UNREADABLE
  }

  const full = await readDataUrl(file)
  if (full === undefined || parsePromptImage(full) === undefined) {
    return UNREADABLE
  }

  const thumbnail = await shrinkToThumbnail(full)
  return thumbnail === undefined ? UNREADABLE : { kind: "read", image: { full, thumbnail } }
}

const UNREADABLE = { kind: "unreadable" } as const satisfies PromptImageReading
