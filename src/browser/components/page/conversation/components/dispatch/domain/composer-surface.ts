// 入力欄のサーフェス（`<textarea>` とマークダウンエディタ）と、サーフェスが映す下書き・サーフェスから届くキーの形。

import type { Ref } from "react"

import type { ComposerSurface, Draft } from "../../../stores/composer-draft.ts"

export type { ComposerSurface }

/** キーの読み替えに使う値。React の合成イベントとエディタの素の `KeyboardEvent` のどちらからも作る。 */
export type ComposerKey = {
  readonly key: string
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly shiftKey: boolean
  readonly keyCode: number
  readonly isComposing: boolean
  readonly preventDefault: () => void
}

export function composerKeyOf(event: KeyboardEvent): ComposerKey {
  return {
    key: event.key,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    shiftKey: event.shiftKey,
    keyCode: event.keyCode,
    isComposing: event.isComposing,
    preventDefault: () => {
      event.preventDefault()
    },
  }
}

/** 面が受けて入力欄のロジックへ渡す呼び先。貼り付けはファイルのときだけ `preventDefault` する。 */
export type ComposerSurfaceHandlers = {
  readonly onChange: (draft: Draft) => void
  /** 処理した（面の既定の振る舞いへ流さない）なら true。 */
  readonly onKeyDown: (key: ComposerKey) => boolean
  readonly onPaste: (event: Pick<ClipboardEvent, "clipboardData" | "preventDefault">) => void
}

/** 2つの面が受け取る props。 */
export type ComposerSurfaceProps = ComposerSurfaceHandlers & {
  readonly ref: Ref<ComposerSurface>
  /** マウント時に1回だけ読む。以後の書き換えは `ComposerSurface.replace`・`reset` で受ける。 */
  readonly initialDraft: Draft
  readonly placeholder: string
  readonly label: string
}
