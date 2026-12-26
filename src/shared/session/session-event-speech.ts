// セッションの出来事（`SessionEvent`）のうち、`speak` ツールの呼び出しに関するものの型。

import type { Expression } from "../character-pack/expression.ts"
import type { ToolUseId } from "./tool-use-id.ts"

/** `speak` ツールの呼び出し。セリフと表情。 */
export type SpeechEvent = {
  readonly kind: "speech"
  readonly text: string
  readonly expression: Expression
}

/**
 * メインが呼んだ `speak` の呼び出し。サーバの中だけで流れる。
 * `CallReview.pass` が同じ `toolUseId` の `tool-finished` まで預かり、差し戻されていなければ `speech` に変えて流す（畳み込み・ブラウザには届かない）。
 */
export type SpeakCalledEvent = {
  readonly kind: "speak-called"
  readonly toolUseId: ToolUseId
  readonly speech: SpeechEvent
}

/**
 * メインの `speak` が描かれた印。サーバの中だけで流れ、`CallReview.pass` が `speech` の直後に足す。
 * `Agent` ツールの委譲先の `speak` も `speech` で届き、出どころが分からないので、メインのものだけを数える記録（トークン消費）がこの印を読む。
 * レーンの委譲先の `speak` は `speech` にならず、`lane-speech` で届く。
 * 畳み込みの姿は変えず、ブラウザへも配らない。
 */
export type SpeakDrawnEvent = { readonly kind: "speak-drawn" }

/** メインの `speak` を語彙で差し戻す理由の名前。`report` の規約違反の種類と同じ名前で、判定の順に並べる。 */
export const SPEECH_WORDING_REJECTION_REASONS = [
  "plain-word",
  "field-name-in-speech",
  "foreign-kanji",
] as const

export type SpeechWordingRejectionReason = (typeof SPEECH_WORDING_REJECTION_REASONS)[number]

/**
 * メインの `speak` を語彙で差し戻した記録。サーバの中だけで流れ、`CallReview.pass` が差し戻した呼び出しの `tool-finished` の直後に足す。
 * 使用記録の口なので、畳み込みの姿は変えず、ブラウザへも配らず、復元では出さない。
 * セリフの文面は持たない。
 */
export type SpeechRejectedEvent = {
  readonly kind: "speech-rejected"
  readonly reason: SpeechWordingRejectionReason
  /** `reason` が `plain-word` のときだけ、語彙表の差し戻しの段階の綴り。ほかは空。 */
  readonly plainWordSpellings: readonly string[]
}

/**
 * 通したメインの `speak` で、語彙表の計測の段階の語を見つけた記録。サーバの中だけで流れ、`CallReview.pass` が通した呼び出しの `tool-finished` の直後に足す。
 * 使用記録の口なので、畳み込みの姿は変えず、ブラウザへも配らない。
 * セリフの文面は持たない。
 */
export type SpeechCountedEvent = {
  readonly kind: "speech-counted"
  /** 見つけた計測の段階の項目名。空の記録は流さない。 */
  readonly measuredWordSpellings: readonly string[]
}
