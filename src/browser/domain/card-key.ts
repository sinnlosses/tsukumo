// カードを押すキー（`1`〜`9`。表示中のカードの位置）・前のやり取りを見るキー（`←`）の読み取りと、入力に譲るかの判定。
// カードは、始め方の一覧・区画「次の一手」・お願いの選択肢の札。入力欄へ移る `/` は画面全体のショートカット（`shortcutOf`）が持つ。

export type KeyStrokeEvent = {
  readonly key: string
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly isComposing: boolean
  readonly target?: EventTarget
}

type WelcomeKey = { readonly kind: "card"; readonly index: number } | { readonly kind: "previous" }

const EDITABLE = "input, textarea, select, [contenteditable]"

const CARD_KEY = /^[1-9]$/

export function welcomeKeyOf(event: KeyStrokeEvent): WelcomeKey | undefined {
  if (yieldsToInput(event)) {
    return undefined
  }
  if (event.key === "ArrowLeft") {
    return { kind: "previous" }
  }
  return CARD_KEY.test(event.key) ? { kind: "card", index: Number(event.key) - 1 } : undefined
}

/** 入力要素の中・変換中・修飾キー付きか。 */
export function yieldsToInput(event: KeyStrokeEvent): boolean {
  if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) {
    return true
  }
  return event.target instanceof Element && event.target.closest(EDITABLE) !== null
}
