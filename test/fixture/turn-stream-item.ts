import type {
  TurnForm,
  TurnStreamItem,
} from "../../src/browser/components/page/conversation/components/main-view/domain/turn-stream.ts"
import { turn } from "./turn.ts"

/** 中身の無いやり取りの並び。`forms` に無い番号は全文。 */
export function turnItems(
  ids: readonly number[],
  forms: Readonly<Record<number, TurnForm>> = {},
): readonly TurnStreamItem[] {
  return ids.map((id) => ({ turn: { ...turn([]), id }, form: forms[id] ?? "full" }))
}
