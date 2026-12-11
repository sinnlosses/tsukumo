// `<Composer>` に添える画像の持ち方と、貼り付け・ドロップ・ファイルを選ぶウィンドウからの取り込み。
// ここは state とイベントの読み替えだけを持ち、読み込みそのもの（原寸とコピーを作る・添えられる種類か見分ける）と落とした分の数え方は `readPromptImage`・`admitPromptImages` などの関数が持つ。

import { useRef, useState, type RefObject } from "react"

import type { PromptImage } from "../../../../../../../shared/session-driver/prompt-image.ts"
import { carriesFiles } from "../../../domain/file-drag.ts"
import {
  admitPromptImages,
  promptImageDropText,
  readPromptImage,
  sortPromptImageFiles,
  type PromptImageTray,
} from "../domain/prompt-image.ts"

type UsePromptImageArgs = {
  /** 画像を選び終えたあと、入力欄へフォーカスを戻す。 */
  readonly focusSurface: () => void
}

export type PromptImageModel = {
  /** 画像を選ぶ `<input type="file">` の入れ物（画面には出さず、ボタンから開く）。 */
  readonly imageInputRef: RefObject<HTMLInputElement | null>
  /** 添えた画像（送るまでの間だけ持つ）。 */
  readonly images: readonly PromptImage[]
  /** 直前の取り込みで添えなかった分の知らせ（落とした分があるときだけ）。 */
  readonly dropNotice?: string
  /** ファイルを掴んだまま入力欄の枠の上にあるか。 */
  readonly filesOver: boolean
  readonly onRemoveImage: (index: number) => void
  readonly onPaste: (event: Pick<ClipboardEvent, "clipboardData" | "preventDefault">) => void
  readonly onDragEnter: (event: Pick<DragEvent, "dataTransfer">) => void
  readonly onDragOver: (event: Pick<DragEvent, "dataTransfer" | "preventDefault">) => void
  /** 枠の内側の子へ移っただけのときは、掴んだまま枠の上にあると見る。 */
  readonly onDragLeave: (event: Pick<DragEvent, "currentTarget" | "relatedTarget">) => void
  readonly onDrop: (event: Pick<DragEvent, "dataTransfer" | "preventDefault">) => void
  /** 画像のボタン。ファイルを選ぶウィンドウを開く。 */
  readonly onPickImages: () => void
  /** ファイルを選ぶウィンドウで選び終えたとき。 */
  readonly onImagesChosen: (event: { readonly target: HTMLInputElement }) => void
  /** 字を打ったときに呼び、落とした分の知らせを消す。 */
  readonly dismissDropNotice: () => void
  /** 送った・送信を諦めたときに呼ぶ（送った時点で原寸を手放す。札が消え、以降どこからも開けない）。 */
  readonly reset: () => void
  /** 届かなかった依頼の画像を戻す。戻すまでに添えた画像があれば、そちらを残して戻さない。 */
  readonly restore: (images: readonly PromptImage[]) => void
}

export function usePromptImage(args: UsePromptImageArgs): PromptImageModel {
  const [tray, setTray] = useState<PromptImageTray>(EMPTY_TRAY)
  const [filesOver, setFilesOver] = useState(false)
  const imageInputRef = useRef<HTMLInputElement | null>(null)

  const attachFiles = (files: readonly File[]): void => {
    if (files.length === 0) {
      return
    }
    const sorted = sortPromptImageFiles(files)
    void (async () => {
      const read = await Promise.all(sorted.candidates.map(readPromptImage))
      setTray((current) => admitPromptImages(current, read, sorted.drop))
    })()
  }

  const dismissDropNotice = (): void => {
    setTray((current) => (current.drop === undefined ? current : { images: current.images }))
  }

  return {
    imageInputRef,
    images: tray.images,
    dropNotice: tray.drop === undefined ? undefined : promptImageDropText(tray.drop),
    filesOver,
    onRemoveImage: (index) => {
      setTray((current) => ({ images: current.images.filter((_, at) => at !== index) }))
    },
    onPaste: (event) => {
      const files = [...(event.clipboardData?.files ?? [])]
      if (files.length === 0) {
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
    onPickImages: () => {
      dismissDropNotice()
      imageInputRef.current?.click()
    },
    onImagesChosen: (event) => {
      attachFiles([...(event.target.files ?? [])])
      // 同じファイルを続けて選び直しても `change` が届くように、選んだものを空に戻す（札のほうは state が持っている）。
      event.target.value = ""
      args.focusSurface()
    },
    dismissDropNotice,
    reset: () => {
      setTray(EMPTY_TRAY)
    },
    restore: (images) => {
      setTray((current) => (current.images.length === 0 ? { images } : current))
    },
  }
}

const EMPTY_TRAY = { images: [] } satisfies PromptImageTray
