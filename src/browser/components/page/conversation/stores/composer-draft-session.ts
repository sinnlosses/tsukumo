// 入力欄の外で起きたことに合わせて、下書きを差し替える。
// - 入力欄が見せているセッションが変わった: そのセッションの下書きに入れ替える
// - 描いている件が替わった: 前の件の下書きを取り置き、替わった先の件の下書きに入れ替える
// - 同じセッションのほかのタブで、入力欄の文と同じ依頼・補足メッセージが送られた: 入力欄を空にする
// どれも React の外（フレームの受信）で起きるので、`useSession` と `useSessionOverview` の更新を購読して下書きの store へ書く。
// 読み込み時に1回だけ購読を始め、読み込み時点のセッションから初回を処理する。

import { create } from "zustand"

import type { SessionId } from "../../../../../shared/session/session-id.ts"
import type { SessionRecord } from "../../../../../shared/session/session-record.ts"
import type { SessionSlot } from "../../../../../shared/session/session-slot.ts"
import type { SessionState } from "../../../../../shared/session/session-state.ts"
import {
  type ShownSession,
  shownSlotOf,
  useSessionOverview,
} from "../../../../stores/session-overview.ts"
import { useSession } from "../../../../stores/session.ts"
import { draftOnSessionChange, saveSessionDraft } from "../domain/composer-draft-storage.ts"
import { sendableText } from "../domain/sendable-text.ts"
import { type Draft, EMPTY_DRAFT, useComposerDraft } from "./composer-draft.ts"

type DraftOwnerState = {
  /** いまの下書きが属するセッション。ID が決まる前と、描いている件が替わった直後は無い。 */
  readonly sessionId?: SessionId
  /** ID が決まる前に離れた件の下書き。保存する鍵が無いので、番号でメモリに持つ。 */
  readonly unidentified: ReadonlyMap<SessionSlot, Draft>
}

const useDraftOwner = create<DraftOwnerState>()(() => ({ unidentified: new Map() }))

/** 確定前（`starting`）は無い。 */
function sessionIdOf(state: SessionState): SessionId | undefined {
  return state.session.kind === "starting" ? undefined : state.session.sessionId
}

/** `next` は、ID が決まる前なら無い。 */
function followSession(next?: SessionId): void {
  const { sessionId } = useDraftOwner.getState()
  if (next === sessionId) {
    return
  }
  const shown = draftOnSessionChange(sessionId, next, useComposerDraft.getState().draft)
  useDraftOwner.setState({ sessionId: next })
  if (shown !== undefined) {
    useComposerDraft.getState().resetDraft(shown)
  }
}

/** `arrived` の件の姿はこのあとに届く。それまでは、ID の決まっていないセッションの下書きとして扱う。 */
function followSwitch(left: ShownSession, arrived: ShownSession): void {
  const { sessionId, unidentified } = useDraftOwner.getState()
  const { draft, resetDraft } = useComposerDraft.getState()
  if (sessionId !== undefined) {
    saveSessionDraft(sessionId, draft)
  }
  const leftSlot = sessionId === undefined ? shownSlotOf(left) : undefined
  const arrivedSlot = shownSlotOf(arrived)
  const held = leftSlot === undefined ? unidentified : new Map([...unidentified, [leftSlot, draft]])
  useDraftOwner.setState({
    sessionId: undefined,
    unidentified: new Map([...held].filter(([slot]) => slot !== arrivedSlot)),
  })
  resetDraft((arrivedSlot === undefined ? undefined : held.get(arrivedSlot)) ?? EMPTY_DRAFT)
}

/** 閉じた番号は次に加えた件が使い回すので、並びから消えた件の下書きは捨てる。 */
function forgetClosed(isOpen: (slot: SessionSlot) => boolean): void {
  const { unidentified } = useDraftOwner.getState()
  const rest = [...unidentified].filter(([slot]) => isOpen(slot))
  if (rest.length !== unidentified.size) {
    useDraftOwner.setState({ unidentified: new Map(rest) })
  }
}

/**
 * 新しく登録された依頼・補足メッセージのどれかが入力欄の文と同じなら、入力欄を空にする。
 * 新しく登録されたかは長さでなく参照で見る（古いターンが落ちて記録が縮んでも、残った記録の参照は変わらない）。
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
    useComposerDraft.getState().resetDraft(EMPTY_DRAFT)
  }
}

followSession(sessionIdOf(useSession.getState().state))

useSessionOverview.subscribe((next, previous) => {
  const { overviews, shown, switchCount } = next
  if (overviews !== undefined && overviews !== previous.overviews) {
    forgetClosed((slot) => overviews.some((overview) => overview.slot === slot))
  }
  if (switchCount !== previous.switchCount) {
    followSwitch(previous.shown, shown)
  }
})

useSession.subscribe((next, previous) => {
  followSession(sessionIdOf(next.state))
  // 世代が替わった更新は姿の丸ごとの入れ替えで、開いた時点の履歴にある依頼は送られたばかりではない。
  if (next.generation === previous.generation) {
    clearWhenSentElsewhere(previous.state.records, next.state.records)
  }
})
