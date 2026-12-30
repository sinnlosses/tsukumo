// メインビューでターンの前後へ移るキー（`[` が1つ古いほう、`]` が1つ新しいほう）と、見出しの前後へ移るキー（`{` が前、`}` が後ろ）の読み取りと、ターンの移り先の選び方。

import { yieldsToInput, type KeyStrokeEvent } from "../../../../../../domain/card-key.ts"

export type TurnStep = "older" | "newer"

const STEP_KEYS = { "[": "older", "]": "newer" } as const satisfies Record<string, TurnStep>

const HEADING_KEYS = { "{": "older", "}": "newer" } as const satisfies Record<string, TurnStep>

/** 入力要素の中・変換中・修飾キー付きはブラウザと入力に譲る。 */
export function turnStepOf(event: KeyStrokeEvent): TurnStep | undefined {
  if (yieldsToInput(event)) {
    return undefined
  }
  return event.key === "[" || event.key === "]" ? STEP_KEYS[event.key] : undefined
}

/** `{` が1つ前の見出し、`}` が1つ後ろの見出し。 */
export function headingStepOf(event: KeyStrokeEvent): TurnStep | undefined {
  if (yieldsToInput(event)) {
    return undefined
  }
  return event.key === "{" || event.key === "}" ? HEADING_KEYS[event.key] : undefined
}

/** `turnIds` は古い順。端では `undefined`。 */
export function neighborTurnId(
  turnIds: readonly number[],
  readingTurnId: number,
  step: TurnStep,
): number | undefined {
  const index = turnIds.indexOf(readingTurnId)
  if (index < 0) {
    return undefined
  }
  return turnIds[step === "older" ? index - 1 : index + 1]
}
