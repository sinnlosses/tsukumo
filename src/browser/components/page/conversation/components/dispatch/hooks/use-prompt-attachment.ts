// `<Composer>` に添える画像・文書の持ち方と、貼り付け・ドロップ・ファイルを選ぶウィンドウからの取り込み。
// ここは state とイベントの読み替えだけを持ち、読み込みそのもの（原寸とコピーを作る・種類を中身で見分ける）と落とした分の数え方は `readPromptAttachment`・`admitPromptAttachments` などの関数が持つ。

import { useRef, useState, type RefObject } from "react"

import { MAX_PROMPT_ATTACHMENTS } from "../../../../../../../shared/session-driver/prompt-attachment.ts"
import type { PromptDocument } from "../../../../../../../shared/session-driver/prompt-document.ts"
import type { PromptImage } from "../../../../../../../shared/session-driver/prompt-image.ts"
import { carriesFiles } from "../../../domain/file-drag.ts"
import {
  admitPromptAttachments,
  promptAttachmentDropText,
  promptAttachmentKey,
  readPromptAttachment,
  sortPromptAttachmentFiles,
  type PromptAttachmentReading,
  type PromptAttachmentTray,
} from "../domain/prompt-attachment.ts"

type UsePromptAttachmentArgs = {
  /** ファイルを選び終えたあと、入力欄へフォーカスを戻す。 */
  readonly focusSurface: () => void
}

export type PromptAttachmentModel = {
  /** ファイルを選ぶ `<input type="file">` の入れ物（画面には出さず、ボタンから開く）。 */
  readonly fileInputRef: RefObject<HTMLInputElement | null>
  /** 添えた画像（送るまでの間だけ持つ）。 */
  readonly images: readonly PromptImage[]
  /** 添えた文書（送るまでの間だけ持つ）。 */
  readonly documents: readonly PromptDocument[]
  /** 貼り付けた文（改行は `\n`。送るまでの間だけ持つ）。入力欄の字は書き換わりうるので、送る文に残るものは送るときに選ぶ。 */
  readonly pastes: readonly string[]
  /** 直前の取り込みで添えなかった分の知らせ（落とした分があるときだけ）。 */
  readonly dropNotice?: string
  /** ファイルを掴んだまま入力欄の枠の上にあるか。 */
  readonly filesOver: boolean
  readonly onRemoveImage: (index: number) => void
  readonly onRemoveDocument: (index: number) => void
  readonly onPaste: (event: Pick<ClipboardEvent, "clipboardData" | "preventDefault">) => void
  readonly onDragEnter: (event: Pick<DragEvent, "dataTransfer">) => void
  readonly onDragOver: (event: Pick<DragEvent, "dataTransfer" | "preventDefault">) => void
  /** 枠の内側の子へ移っただけのときは、掴んだまま枠の上にあると見る。 */
  readonly onDragLeave: (event: Pick<DragEvent, "currentTarget" | "relatedTarget">) => void
  readonly onDrop: (event: Pick<DragEvent, "dataTransfer" | "preventDefault">) => void
  /** クリップのボタン。ファイルを選ぶウィンドウを開く。 */
  readonly onPickFiles: () => void
  /** ファイルを選ぶウィンドウで選び終えたとき。 */
  readonly onFilesChosen: (event: { readonly target: HTMLInputElement }) => void
  /** 字を打ったときに呼び、落とした分の知らせを消す。 */
  readonly dismissDropNotice: () => void
  /** 送った・送信を諦めたときに呼ぶ（送った時点で原寸を手放す。札が消え、以降どこからも開けない）。 */
  readonly reset: () => void
  /** 貼り付けた文だけを手放す（質問への答えには載せないので、添付は残す）。 */
  readonly resetPastes: () => void
  /**
   * 届かなかった依頼の添付と貼り付けた文を戻す。戻すまでに添えた添付があれば、そちらを残して戻さない。
   * 貼り付けた文は、下書きが末尾に足されるのに合わせて、いまの分と合わせる。
   */
  readonly restore: (
    images: readonly PromptImage[],
    documents: readonly PromptDocument[],
    pastes: readonly string[],
  ) => void
}

export function usePromptAttachment(args: UsePromptAttachmentArgs): PromptAttachmentModel {
  const [tray, setTray] = useState<PromptAttachmentTray>(EMPTY_TRAY)
  const [pastes, setPastes] = useState<readonly string[]>([])
  const [filesOver, setFilesOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const attachFiles = (files: readonly File[]): void => {
    if (files.length === 0) {
      return
    }
    const sorted = sortPromptAttachmentFiles(files)
    void (async () => {
      const read = await readUpToLimit(sorted.candidates)
      setTray((current) =>
        admitPromptAttachments(current, read.readings, {
          ...sorted.drop,
          overLimit: sorted.drop.overLimit + read.skipped,
        }),
      )
    })()
  }

  const dismissDropNotice = (): void => {
    setTray((current) =>
      current.drop === undefined
        ? current
        : { images: current.images, documents: current.documents },
    )
  }

  return {
    fileInputRef,
    images: tray.images,
    documents: tray.documents,
    pastes,
    dropNotice: tray.drop === undefined ? undefined : promptAttachmentDropText(tray.drop),
    filesOver,
    onRemoveImage: (index) => {
      setTray((current) => ({
        images: current.images.filter((_, at) => at !== index),
        documents: current.documents,
      }))
    },
    onRemoveDocument: (index) => {
      setTray((current) => ({
        images: current.images,
        documents: current.documents.filter((_, at) => at !== index),
      }))
    },
    onPaste: (event) => {
      const files = [...(event.clipboardData?.files ?? [])]
      if (files.length === 0) {
        const text = (event.clipboardData?.getData("text/plain") ?? "").replace(/\r\n?/g, "\n")
        if (text !== "") {
          setPastes((current) => [...current, text])
        }
        return
      }
      // ファイルを貼ったときだけ既定の貼り付けを止める（文字の貼り付けはそのまま通す）。
      event.preventDefault()
      attachFiles(files)
    },
    onDragEnter: (event) => {
      if (carriesFiles(event.dataTransfer ?? undefined)) {
        setFilesOver(true)
      }
    },
    onDragOver: (event) => {
      // ファイルを掴んできたときだけ落とせるようにする（文字のドラッグは入力欄のサーフェスの既定の振る舞いのまま）。
      if (carriesFiles(event.dataTransfer ?? undefined)) {
        event.preventDefault()
      }
    },
    onDragLeave: ({ currentTarget, relatedTarget }) => {
      const stillInside =
        currentTarget instanceof Node &&
        relatedTarget instanceof Node &&
        currentTarget.contains(relatedTarget)
      if (!stillInside) {
        setFilesOver(false)
      }
    },
    onDrop: (event) => {
      setFilesOver(false)
      const files = [...(event.dataTransfer?.files ?? [])]
      if (files.length === 0) {
        return
      }
      event.preventDefault()
      attachFiles(files)
    },
    onPickFiles: () => {
      dismissDropNotice()
      fileInputRef.current?.click()
    },
    onFilesChosen: (event) => {
      attachFiles([...(event.target.files ?? [])])
      // 同じファイルを続けて選び直しても `change` が届くように、選んだものを空に戻す（札のほうは state が持っている）。
      event.target.value = ""
      args.focusSurface()
    },
    dismissDropNotice,
    reset: () => {
      setTray(EMPTY_TRAY)
      setPastes([])
    },
    resetPastes: () => {
      setPastes([])
    },
    restore: (images, documents, unsentPastes) => {
      setPastes((current) => [...unsentPastes, ...current])
      setTray((current) =>
        current.images.length + current.documents.length === 0 ? { images, documents } : current,
      )
    },
  }
}

/** 届いた順に1件ずつ読み、読めた（同じファイルは1件と数える）件数が上限に達したら残りは読まずに数だけ返す。 */
async function readUpToLimit(files: readonly File[]): Promise<{
  readonly readings: readonly PromptAttachmentReading[]
  readonly skipped: number
}> {
  const readings: PromptAttachmentReading[] = []
  const keys = new Set<string>()
  for (const file of files) {
    if (keys.size >= MAX_PROMPT_ATTACHMENTS) {
      break
    }
    const reading = await readPromptAttachment(file)
    readings.push(reading)
    if (reading.kind !== "unreadable") {
      // 同じ取り込みの中で同じファイルを2つ読んでも、3つ目を押し出さない
      keys.add(promptAttachmentKey(reading))
    }
  }
  return { readings, skipped: files.length - readings.length }
}

const EMPTY_TRAY = { images: [], documents: [] } satisfies PromptAttachmentTray
