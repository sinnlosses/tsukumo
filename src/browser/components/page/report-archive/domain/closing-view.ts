// 舞台と紙の頭に出す、締めのひとことの扱い。吹き出しを出すのは書いたパックを使っているときだけ。

import type {
  CharacterInfo,
  CharacterPackEntry,
} from "../../../../../shared/character-pack/character.ts"
import type { Expression } from "../../../../../shared/character-pack/expression.ts"
import type { ArchivedReport } from "../../../../../shared/session/report-archive.ts"
import { DEFAULT_CHARACTER_NAME } from "../../../../domain/portrait-appearance.ts"

export type ClosingView =
  | { readonly kind: "none" }
  | {
      readonly kind: "speech"
      readonly text: string
      readonly expression: Expression
      readonly speakerName: string
    }
  | { readonly kind: "other-pack"; readonly writerName: string }

export function closingViewOf(
  closing: ArchivedReport["closing"],
  character: CharacterInfo | undefined,
  packs: readonly CharacterPackEntry[],
): ClosingView {
  if (closing.kind === "none" || character === undefined) {
    return { kind: "none" }
  }
  if (closing.pack !== character.pack) {
    const writer = packs.find((entry) => entry.name === closing.pack)
    return { kind: "other-pack", writerName: writer?.label ?? closing.pack }
  }
  return {
    kind: "speech",
    text: closing.text,
    expression: closing.expression,
    speakerName: character.name ?? DEFAULT_CHARACTER_NAME,
  }
}
