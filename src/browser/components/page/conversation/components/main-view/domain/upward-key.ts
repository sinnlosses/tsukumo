// ブラウザが上へ送るキーの読み取り。

import { yieldsToInput, type KeyStrokeEvent } from "../../../../../../domain/card-key.ts"

type ScrollKeyEvent = Pick<KeyStrokeEvent, "key" | "isComposing" | "target"> & {
  readonly shiftKey: boolean
}

const UPWARD_KEYS: ReadonlySet<string> = new Set(["ArrowUp", "PageUp", "Home"])

/** 入力要素の中と変換中は数えない。修飾キー付きの `ArrowUp` は、先頭まで送るので数える。 */
export function isUpwardKey(event: ScrollKeyEvent): boolean {
  const { key, isComposing, target } = event
  const typing = yieldsToInput({
    key,
    isComposing,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    ...(target === undefined ? {} : { target }),
  })
  return !typing && (UPWARD_KEYS.has(key) || (key === " " && event.shiftKey))
}
