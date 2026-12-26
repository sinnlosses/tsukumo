// 組み立て中の答え（`useInquiryDraft`）を、再読み込みをまたいで保つ。
// - 答えが変わったら、その答え待ちの ID で端末へ保存する
// - 答え待ちが届いた（先頭が替わった）とき、メモリの答えがその ID のものでなければ、保存分を戻す
// - 答え待ちが消えた（答え終わった）とき、その ID の保存を消す
// どれも React の外（フレームの受信）で起きるので、読み込み時に1回だけ購読を始める。

import type { SessionState } from "../../../../../shared/session/session-state.ts"
import { DENIAL_LABELS, PERMISSION_LABELS } from "../../../../domain/allow-or-deny-label.ts"
import { useSession } from "../../../../stores/session.ts"
import {
  clearInquiryDraft,
  loadInquiryDraft,
  saveInquiryDraft,
  type OptionLabelsOf,
} from "../domain/inquiry-draft-storage.ts"
import { useInquiryDraft } from "./inquiry-draft.ts"

type Ask = { readonly kind: "none" } | { readonly kind: "open"; readonly id: string }

/** 答え待ちを先に、無ければ自動判定の拒否の先頭（`useInquiryAnswer` と同じ選び方）。 */
function askOf(state: SessionState): Ask {
  const pending = state.pending[0]
  if (pending !== undefined) {
    return { kind: "open", id: pending.id }
  }
  const denial = state.permissionDenials[0]
  return denial === undefined ? { kind: "none" } : { kind: "open", id: denial.toolUseId }
}

/** `id` の答え待ち（または拒否）の、問ごとの選択肢のラベルの並び。 */
function labelsOfAsk(state: SessionState, id: string): OptionLabelsOf {
  const pending = state.pending.find((candidate) => candidate.id === id)
  if (pending !== undefined) {
    return (questionIndex) =>
      pending.kind === "permission"
        ? PERMISSION_LABELS
        : (pending.questions[questionIndex]?.options.map((option) => option.label) ?? [])
  }
  return () => DENIAL_LABELS
}

function restore(state: SessionState): void {
  const ask = askOf(state)
  if (ask.kind === "none" || useInquiryDraft.getState().draft?.pendingId === ask.id) {
    return
  }
  const loaded = loadInquiryDraft(ask.id, labelsOfAsk(state, ask.id))
  if (loaded.kind === "found") {
    useInquiryDraft.setState({ draft: { pendingId: ask.id, answer: loaded.answer } })
  }
}

restore(useSession.getState().state)

useSession.subscribe((next, previous) => {
  const previousAsk = askOf(previous.state)
  if (previousAsk.kind === "open" && !stillAsked(next.state, previousAsk.id)) {
    clearInquiryDraft(previousAsk.id)
  }
  const nextAsk = askOf(next.state)
  if (nextAsk.kind === "open" && (previousAsk.kind === "none" || previousAsk.id !== nextAsk.id)) {
    restore(next.state)
  }
})

useInquiryDraft.subscribe((next, previous) => {
  if (next.draft === previous.draft || next.draft === undefined) {
    return
  }
  const { pendingId, answer } = next.draft
  const state = useSession.getState().state
  if (!stillAsked(state, pendingId)) {
    return
  }
  saveInquiryDraft(pendingId, answer, labelsOfAsk(state, pendingId))
})

function stillAsked(state: SessionState, id: string): boolean {
  return (
    state.pending.some((pending) => pending.id === id) ||
    state.permissionDenials.some((denial) => denial.toolUseId === id)
  )
}
