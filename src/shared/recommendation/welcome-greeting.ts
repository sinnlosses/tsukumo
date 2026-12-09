// 迎えの挨拶の形と、吹き出しに出す1行の組み立て。
// 挨拶は札の名前も前回の残りも持たず、それぞれを差し込む位置に差し込み口を1つ持つ。

import type { Expression } from "../character-pack/expression.ts"
import { clipWithEllipsis } from "../utils/clip-text.ts"
import type { ReactionLine } from "./reaction.ts"

/** 札があるときの文で、先頭の札の名前を差し込む位置。 */
export const WELCOME_GREETING_CARD_MARK = "{札}"

/** 続きからのおかえりの文で、前回の残りを差し込む位置。 */
export const WELCOME_GREETING_REMAINING_MARK = "{残り}"

/** 差し込む残りの上限（コードポイント）。超えたら切って「…」を足す。 */
export const MAX_WELCOME_REMAINING_LENGTH = 40

/**
 * 迎えの挨拶1つ。
 * `withCard` は {@link WELCOME_GREETING_CARD_MARK} をちょうど1つ持ち、`withoutCard` は持たない。
 * `withRemaining` は続きから迎えるときだけ書かせ、{@link WELCOME_GREETING_REMAINING_MARK} をちょうど1つ持ち、札の印を持たない。
 * どの文も、自分の印でない差し込み口を持たない。
 */
export type WelcomeGreeting = {
  readonly withCard: string
  readonly withoutCard: string
  readonly withRemaining?: string
  readonly expression: Expression
}

/**
 * 状態に持つ挨拶。
 *
 * - `none`: 書き始める前（または起こし直し・`/clear` の直後でまだ書き始めていない）
 * - `writing`: 書いている途中（吹き出しには「…」を出す）
 * - `written`: 書けた、または書けず直近の挨拶を出す
 * - `unwritten`: 書けず、直近の挨拶も無い（60秒の締め切りを過ぎた場合も同じ。挨拶を出さない）
 */
export type WelcomeGreetingState =
  | { readonly kind: "none" }
  | { readonly kind: "writing" }
  | { readonly kind: "written"; readonly greeting: WelcomeGreeting }
  | { readonly kind: "unwritten" }

/** 始め方の一覧の先頭の札。`name` は挨拶に差し込む名前。 */
export type WelcomeHead =
  | { readonly kind: "none" }
  | { readonly kind: "card"; readonly name: string }

export const NO_WELCOME_HEAD = { kind: "none" } as const satisfies WelcomeHead

/** 画面が表示した挨拶の1行として受け取る文の上限（文字）。運ぶための素朴な上限で、形は {@link isWelcomeGreetingLine} が見る。 */
export const MAX_SHOWN_WELCOME_GREETING_LENGTH = 200

/** 先頭の札があればその名前を差し込んだ文、無ければ札なしの文。 */
export function welcomeGreetingLine(greeting: WelcomeGreeting, head: WelcomeHead): ReactionLine {
  return {
    text:
      head.kind === "card"
        ? greeting.withCard.replace(WELCOME_GREETING_CARD_MARK, () => head.name)
        : greeting.withoutCard,
    expression: greeting.expression,
  }
}

/** 前回の残りを差し込んだ1行。組めなければ `none`。 */
export type WelcomeRemainingLine =
  | { readonly kind: "none" }
  | { readonly kind: "line"; readonly line: ReactionLine }

/**
 * 続きからのおかえりの、前回の残りを差し込んだ1行。
 * 吹き出しは1行なので、残りは空白の並び（改行を含む）を空白1つに畳み、末尾の句点を1つ落として
 * {@link MAX_WELCOME_REMAINING_LENGTH} 字で切る。
 * 挨拶が差し込み口のある文を持たない・整えた残りが空なら `none`。
 */
export function welcomeRemainingLine(
  greeting: WelcomeGreeting,
  remaining: string,
): WelcomeRemainingLine {
  const { withRemaining } = greeting
  const text = clipWithEllipsis(
    remaining.trim().replace(/\s+/g, " ").replace(/。$/, ""),
    MAX_WELCOME_REMAINING_LENGTH,
  )
  return withRemaining === undefined || text === ""
    ? { kind: "none" }
    : {
        kind: "line",
        line: {
          text: withRemaining.replace(WELCOME_GREETING_REMAINING_MARK, () => text),
          expression: greeting.expression,
        },
      }
}

/**
 * その1行が、この挨拶から {@link welcomeGreetingLine} で組める文か。
 * 札なしの文そのものか、札ありの文の差し込み口に空でない名前を差し込んだ文で、表情も挨拶のものに限る。
 */
export function isWelcomeGreetingLine(greeting: WelcomeGreeting, line: ReactionLine): boolean {
  if (line.expression !== greeting.expression) {
    return false
  }
  if (line.text === greeting.withoutCard) {
    return true
  }
  const mark = greeting.withCard.indexOf(WELCOME_GREETING_CARD_MARK)
  if (mark < 0) {
    return false
  }
  const before = greeting.withCard.slice(0, mark)
  const after = greeting.withCard.slice(mark + WELCOME_GREETING_CARD_MARK.length)
  return (
    line.text.length > before.length + after.length &&
    line.text.startsWith(before) &&
    line.text.endsWith(after)
  )
}
