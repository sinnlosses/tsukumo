// `<Composer>` の下書きの書き換えと保存。打った字と `/` `@` のボタンを下書きへ映し、打ちかけをセッションごとに保つ。

import type { RefObject } from "react"

import type { SessionId } from "../../../../../../../shared/session/session-id.ts"
import { useDebouncedCallback } from "../../../../../../hooks/use-debounced-callback.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { clearSessionDraft, saveSessionDraft } from "../../../domain/composer-draft-storage.ts"
import { EMPTY_DRAFT, useComposerDraft, type Draft } from "../../../stores/composer-draft.ts"
import type { ComposerSurface } from "../domain/composer-surface.ts"
import { insertedTrigger, type CompletionTrigger } from "./use-suggestion.ts"

type UseComposerDraftArgs = {
  readonly surfaceRef: RefObject<ComposerSurface | null>
  readonly resetSuggestion: () => void
  /** 字を打ったら、添えなかった分の知らせを消す。 */
  readonly dismissDropNotice: () => void
}

type ComposerDraftModel = {
  /** 入力が止まったら打ちかけを保つ。 */
  readonly keepDraft: (draft: Draft) => void
  /** 送ったので、打ちかけを消す。 */
  readonly discardDraft: () => void
  readonly onChange: (draft: Draft) => void
  /** キャレットの位置にその文字を打ち、入力欄へフォーカスを戻す。 */
  readonly onInsertTrigger: (trigger: CompletionTrigger) => void
}

export function useComposerDraftEditing(args: UseComposerDraftArgs): ComposerDraftModel {
  const draft = useComposerDraft((state) => state.draft)
  const typeDraft = useComposerDraft((state) => state.typeDraft)
  const replaceDraft = useComposerDraft((state) => state.replaceDraft)
  const sessionId = useSession((session) =>
    session.state.session.kind === "starting" ? undefined : session.state.session.sessionId,
  )
  const saveDraftLater = useDebouncedCallback((id: SessionId, stopped: Draft) => {
    saveSessionDraft(id, stopped)
  }, DRAFT_SAVE_DELAY_MS)

  const keepDraft = (kept: Draft): void => {
    if (sessionId !== undefined) {
      saveDraftLater(sessionId, kept)
    }
  }

  return {
    keepDraft,
    discardDraft: () => {
      if (sessionId !== undefined) {
        saveDraftLater(sessionId, EMPTY_DRAFT)
        clearSessionDraft(sessionId)
      }
    },
    onChange: (changed) => {
      typeDraft(changed)
      keepDraft(changed)
      args.resetSuggestion()
      args.dismissDropNotice()
    },
    onInsertTrigger: (trigger) => {
      // ボタンを押した時点で入力欄のフォーカスは外れているが、選択の位置は残っている。
      // 打っていない間にキャレットを動かしただけでは下書きの `caret` は追いつかないので、入力欄から読めるならそちらを使う。
      const caret = args.surfaceRef.current?.caret() ?? draft.caret
      replaceDraft(insertedTrigger(draft, caret, trigger))
      args.resetSuggestion()
      args.surfaceRef.current?.focus()
    },
  }
}

const DRAFT_SAVE_DELAY_MS = 1000
