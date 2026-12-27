// 始め方の一覧と区画「次の一手」でカードを押すキー（`1`〜`9`。表示中のカードの位置）・前のやり取りを見るキー（`←`）の読み取り。
// 入力欄へ移る `/` は画面全体のショートカット（`shortcutOf`）が持つ。

import { yieldsToInput, type TurnStepKeyEvent } from "./turn-step-key.ts"

type WelcomeKey = { readonly kind: "card"; readonly index: number } | { readonly kind: "previous" }

export type WelcomeKeyEvent = TurnStepKeyEvent

export function welcomeKeyOf(event: WelcomeKeyEvent): WelcomeKey | undefined {
  if (yieldsToInput(event)) {
    return undefined
  }
  if (event.key === "ArrowLeft") {
    return { kind: "previous" }
  }
  return CARD_KEY.test(event.key) ? { kind: "card", index: Number(event.key) - 1 } : undefined
}

const CARD_KEY = /^[1-9]$/
