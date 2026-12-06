// 始め方の一覧と区画「次の一手」でカードを押すキー（`1`〜`9`。表示中のカードの位置）・前のやり取りを見るキー（`←`）の読み取り。
// 入力欄へ移る `/` は画面全体のショートカット（`shortcutOf`）が持つ。

type WelcomeKey = { readonly kind: "card"; readonly index: number } | { readonly kind: "previous" }

export type WelcomeKeyEvent = {
  readonly key: string
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly isComposing: boolean
  readonly target?: EventTarget
}

const EDITABLE = "input, textarea, select, [contenteditable]"

/** 入力要素の中・変換中・修飾キー付きは入力とブラウザに譲る。 */
export function welcomeKeyOf(event: WelcomeKeyEvent): WelcomeKey | undefined {
  if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) {
    return undefined
  }
  if (event.target instanceof Element && event.target.closest(EDITABLE) !== null) {
    return undefined
  }
  if (event.key === "ArrowLeft") {
    return { kind: "previous" }
  }
  return CARD_KEY.test(event.key) ? { kind: "card", index: Number(event.key) - 1 } : undefined
}

const CARD_KEY = /^[1-9]$/
