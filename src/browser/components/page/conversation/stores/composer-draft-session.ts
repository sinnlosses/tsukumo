// 入力欄の外で起きたことに合わせて、下書きを差し替える。
// - 入力欄が見せているセッションが変わった: そのセッションの下書きに入れ替える
// - 同じセッションのほかのタブで、入力欄の文と同じ依頼・補足メッセージが送られた: 入力欄を空にする
// どちらも React の外（フレームの受信）で起きるので、`useSession` の更新を購読して下書きの store へ書く。
// 読み込み時に1回だけ購読を始め、読み込み時点のセッションから初回を処理する。

import type { SessionId } from "../../../../../shared/session/session-id.ts"
import type { SessionRecord } from "../../../../../shared/session/session-record.ts"
import type { SessionState } from "../../../../../shared/session/session-state.ts"
import { useSession } from "../../../../stores/session.ts"
import { draftOnSessionChange } from "../domain/composer-draft-storage.ts"
import { sendableText } from "../domain/sendable-text.ts"
import { EMPTY_DRAFT, useComposerDraft } from "./composer-draft.ts"

/** 確定前（`starting`）は `id` が無い。 */
type ShownSession = { readonly id?: SessionId }

function shownSession(state: SessionState): ShownSession {
  return state.session.kind === "starting" ? {} : { id: state.session.sessionId }
}

function replaceOnSessionChange(previous: ShownSession, next: ShownSession): void {
  const shown = draftOnSessionChange(previous.id, next.id, useComposerDraft.getState().draft)
  if (shown !== undefined) {
    useComposerDraft.getState().replaceDraft(shown)
  }
}

/**
 * 新しく積まれた依頼・補足メッセージのどれかが入力欄の文と同じなら、入力欄を空にする。
 * 新しく積まれたかは長さでなく参照で見る（古いターンが落ちて記録が縮んでも、残った記録の参照は変わらない）。
 */
function clearWhenSentElsewhere(
  previous: readonly SessionRecord[],
  next: readonly SessionRecord[],
): void {
  const typed = sendableText(useComposerDraft.getState().draft.text)
  if (typed === undefined || next === previous) {
    return
  }
  const earlier = new Set(previous)
  const sent = next.some(
    (record) =>
      !earlier.has(record) &&
      (record.kind === "request" || record.kind === "aside") &&
      record.text === typed,
  )
  if (sent) {
    useComposerDraft.getState().replaceDraft(EMPTY_DRAFT)
  }
}

replaceOnSessionChange({}, shownSession(useSession.getState().state))

useSession.subscribe((next, previous) => {
  const nextSession = shownSession(next.state)
  const previousSession = shownSession(previous.state)
  if (nextSession.id !== previousSession.id) {
    replaceOnSessionChange(previousSession, nextSession)
  }
  // 世代が替わった更新は姿の丸ごとの入れ替えで、開いた時点の履歴にある依頼は送られたばかりではない。
  if (next.generation === previous.generation) {
    clearWhenSentElsewhere(previous.state.records, next.state.records)
  }
})
