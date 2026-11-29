// 使い方の見直しのコマンドの手続き。形は `usageReviewContract`。
// ここは表の行（`usageReviewCommands`）へ委ね、受け付けなかったことを契約のエラーに訳すだけ。

import { implement } from "@orpc/server"

import { usageReviewContract } from "../../../../shared/contract/usage-review.ts"
import { FRAME_ERROR_REASON } from "../../../../shared/frame-error-reason.ts"
import { isRunnableUsageProposal } from "../../../../shared/usage/usage-proposal.ts"
import { refusedUnlessAccepted } from "../../../adapter/command-refusal.ts"
import { receiveFeatureCommand } from "../../../core/command-receiver.ts"
import { findUsageProposalWithDays } from "../../core/review/usage-proposal-find.ts"
import {
  type UsageReviewCommandPorts,
  type UsageReviewSession,
  usageReviewCommands,
} from "../../core/review/usage-review-command.ts"

export function usageReviewProcedure(ports: UsageReviewCommandPorts) {
  const procedure = implement(usageReviewContract).$context<{
    readonly session: UsageReviewSession
  }>()
  return procedure.router({
    start: procedure.start.handler(({ input, context, errors }) =>
      refusedUnlessAccepted(
        receiveFeatureCommand(
          usageReviewCommands(ports, context.session).start,
          input,
          context.session,
        ),
        errors,
      ),
    ),
    runProposal: procedure.runProposal.handler(({ input, context, errors }) => {
      const found = findUsageProposalWithDays(context.session.state(), input)
      if (found === undefined) {
        throw errors.REFUSED({ data: { reason: FRAME_ERROR_REASON.usageProposalNotFound } })
      }
      if (!isRunnableUsageProposal(found.proposal)) {
        throw errors.REFUSED({ data: { reason: FRAME_ERROR_REASON.usageProposalSelfOnly } })
      }
      return refusedUnlessAccepted(
        receiveFeatureCommand(
          usageReviewCommands(ports, context.session).runProposal,
          input,
          context.session,
        ),
        errors,
      )
    }),
    interrupt: procedure.interrupt.handler(({ input, context, errors }) =>
      refusedUnlessAccepted(
        receiveFeatureCommand(
          usageReviewCommands(ports, context.session).interrupt,
          input,
          context.session,
        ),
        errors,
      ),
    ),
    dismissProposal: procedure.dismissProposal.handler(({ input, context, errors }) =>
      refusedUnlessAccepted(
        receiveFeatureCommand(
          usageReviewCommands(ports, context.session).dismissProposal,
          input,
          context.session,
        ),
        errors,
      ),
    ),
    adoptProposal: procedure.adoptProposal.handler(({ input, context, errors }) =>
      refusedUnlessAccepted(
        receiveFeatureCommand(
          usageReviewCommands(ports, context.session).adoptProposal,
          input,
          context.session,
        ),
        errors,
      ),
    ),
  })
}
