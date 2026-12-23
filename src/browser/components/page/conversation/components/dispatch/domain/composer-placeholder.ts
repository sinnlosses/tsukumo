// 入力欄の置き文字と入力欄の名前（`aria-label`）の字。

const ANSWER_PLACEHOLDER = "選択肢以外の答えを書く…"
const PHONE_ANSWER_PLACEHOLDER = "答えを書くか、上で選ぶ"

export function answerPlaceholder(phone: boolean): string {
  return phone ? PHONE_ANSWER_PLACEHOLDER : ANSWER_PLACEHOLDER
}

const REQUEST_LABEL = "依頼を書く"
const ANSWER_LABEL = "質問への答えを書く"
const CHAT_LABEL = "話しかける"

export function composerLabel(answering: boolean, chatMode: boolean): string {
  if (answering) {
    return ANSWER_LABEL
  }
  return chatMode ? CHAT_LABEL : REQUEST_LABEL
}

const ASIDE_PLACEHOLDER = "メッセージを書く（作業は止めずに届く）"

/**
 * キャラクターがまだ届いていない・名前が無いときは、名前を使わずに操作だけを伝える（`"claude"` へ戻さない）。
 */
export function composerPlaceholder(
  name: string | undefined,
  chatMode: boolean,
  working: boolean,
): string {
  if (chatMode) {
    return name === undefined ? "話しかける" : `${name}に話しかける`
  }
  if (working) {
    return ASIDE_PLACEHOLDER
  }
  return name === undefined ? "依頼を書く" : `${name}への依頼を書く`
}
