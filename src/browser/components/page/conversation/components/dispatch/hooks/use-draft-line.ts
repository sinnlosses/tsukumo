// ほかの画面から頼まれた1行を、入力欄の下書きの頭に入れてフォーカスを送る（送信はしない）。

import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"
import { useComposerFocus } from "../../../../../../stores/composer-focus.ts"
import { useDraftLineRequest } from "../../../../../../stores/draft-line-request.ts"
import { type Draft, useComposerDraft } from "../../../stores/composer-draft.ts"

/** 打ちかけは消さず、頼まれた行の後ろに残す。キャレットは頼まれた行の末尾に置く。 */
export function useDraftLine(keepDraft: (draft: Draft) => void): void {
  const line = useDraftLineRequest((state) => state.line)

  useExternalSync(() => {
    if (line === undefined) {
      return
    }
    const { draft, replaceDraft } = useComposerDraft.getState()
    const next = { text: draft.text === "" ? line : `${line}\n${draft.text}`, caret: line.length }
    replaceDraft(next)
    keepDraft(next)
    useDraftLineRequest.getState().clear()
    useComposerFocus.getState().requestFocus()
  }, [line, keepDraft])
}
