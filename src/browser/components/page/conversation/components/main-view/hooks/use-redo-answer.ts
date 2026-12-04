// 答えた質問に付ける「答え直す」の口。
// 押すと訂正の補足の下書きを入力欄へ足すだけで、送らず、フォーカスも動かさない。

import type { MainViewQuestion } from "../../../../../../../shared/session/main-view-shape.ts"
import { useComposerDraft } from "../../../stores/composer-draft.ts"
import { redoDraftOf } from "../domain/question-answer-post.ts"

export type RedoAnswer =
  | { readonly kind: "none" }
  | { readonly kind: "offered"; readonly onRedo: () => void }

/** `redo`: いちばん新しいやり取りの、いちばん新しい質問の記録か。 */
export function useRedoAnswer(entry: MainViewQuestion, redo: boolean): RedoAnswer {
  const appendToDraft = useComposerDraft((state) => state.appendToDraft)
  return redo && entry.answers.length > 0
    ? { kind: "offered", onRedo: () => appendToDraft(redoDraftOf(entry)) }
    : { kind: "none" }
}
