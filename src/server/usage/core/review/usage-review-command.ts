// 見直しが受けるコマンドの表。

import type {
  UsageProposalKeyInput,
  usageReviewContract,
} from "../../../../shared/contract/usage-review.ts"
import { FRAME_ERROR_REASON } from "../../../../shared/frame-error-reason.ts"
import { BUILTIN_SESSION_DEFAULT } from "../../../../shared/session/session-default.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import type { SessionState } from "../../../../shared/session/session-state.ts"
import { isRunnableUsageProposal } from "../../../../shared/usage/usage-proposal.ts"
import type { CommandEventSink, FeatureCommandTable } from "../../../core/command-receiver.ts"
import { type FoundUsageProposal, findUsageProposalWithDays } from "./usage-proposal-find.ts"
import type { UsageReviewRunner } from "./usage-review-runner.ts"

export type UsageReviewCommandPorts = {
  /**
   * トークン消費の画面の札から提案を1件見送り、流し直す `usage-proposal-dismissed` を返す。
   * 書き込みは失敗しても投げない口なので、返すイベントは常に1つ。
   */
  readonly dismissUsageProposal: (dismissal: UsageProposalKeyInput) => SessionEvent
  /** 「自分でやった」の提案を採用の控えに書き、`usage-proposal-adopted` を返す。書かなかったときもイベントは1つ。 */
  readonly adoptUsageProposal: (adoption: FoundUsageProposal) => SessionEvent
  readonly runner: Pick<UsageReviewRunner, "startReview" | "runProposal" | "interrupt">
}

/**
 * 手続きの context の `session` のうち、この表が読むもの。
 * 走りが流すイベントは `generation()` を流すたびに引くので、起こし直しをまたいでもいまの代へ流れる。
 */
export type UsageReviewSession = CommandEventSink & {
  readonly state: () => Pick<SessionState, "model" | "usageReview" | "previousUsageReview">
}

/** 見直しが受けるコマンドの表。走りが流すイベントの行き先が `session` なので、コマンドを受けるたびに作る。 */
export function usageReviewCommands(
  ports: UsageReviewCommandPorts,
  session: UsageReviewSession,
): FeatureCommandTable<typeof usageReviewContract> {
  const emit = (event: SessionEvent): void => {
    session.generation().emit(event)
  }
  const model = (): string => session.state().model ?? BUILTIN_SESSION_DEFAULT.model
  return {
    start: {
      kind: "call",
      receive: async () => ports.runner.startReview(model(), emit),
      failure: FRAME_ERROR_REASON.usageReviewRunning,
    },
    // 提案が見つからないときと、ボタンが self の提案の断りは手続きが先に返す（この行の断りは走っているときだけ）。
    // ここでも self を外すのは、手続きを通らない呼び出しで問い合わせを起こさないため。
    runProposal: {
      kind: "call",
      receive: async (input) => {
        const found = findUsageProposalWithDays(session.state(), input)
        return (
          found !== undefined &&
          isRunnableUsageProposal(found.proposal) &&
          ports.runner.runProposal(found.proposal, model(), found.days, emit)
        )
      },
      failure: FRAME_ERROR_REASON.usageReviewRunning,
    },
    interrupt: {
      kind: "call",
      receive: async () => {
        ports.runner.interrupt()
        return true
      },
      failure: FRAME_ERROR_REASON.usageReviewInterruptFailed,
    },
    // 起こし直さない（書いて、`usage-proposal-dismissed` を流すだけ）。
    dismissProposal: {
      kind: "write",
      receive: ports.dismissUsageProposal,
      failure: FRAME_ERROR_REASON.usageProposalDismissFailed,
    },
    // 起こし直さない。見つからない提案と、ボタンが self でない提案は断る。
    adoptProposal: {
      kind: "write",
      receive: (input) => {
        const found = findUsageProposalWithDays(session.state(), input)
        return found !== undefined && found.proposal.followUp === "self"
          ? ports.adoptUsageProposal(found)
          : undefined
      },
      failure: FRAME_ERROR_REASON.usageProposalAdoptFailed,
    },
  }
}
