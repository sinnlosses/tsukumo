// `speak` の引数（セリフと表情）を、tsukumo 内部の `speech` イベントに変換する。
// 引数は外部由来の値なので、unknown で受けて検証する。

import type { Expression } from "../../../../shared/character-pack/expression.ts"
import type { SpeechEvent } from "../../../../shared/session/session-event-speech.ts"
import { speakInputSchema } from "./speak-input.ts"

export function speechEvents(
  input: unknown,
  expressions: readonly Expression[],
): readonly SpeechEvent[] {
  const parsed = speakInputSchema(expressions).safeParse(input)
  if (!parsed.success) {
    return []
  }

  return [{ kind: "speech", text: parsed.data.text, expression: parsed.data.expression }]
}
