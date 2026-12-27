// 受付の手続き。形は `taskIntakeContract`。受付キューへ委ね、受け付けなかったことを契約のエラーに訳すだけ。

import { implement } from "@orpc/server"

import { taskIntakeContract } from "../../../shared/contract/task-intake.ts"
import { refusedUnlessAccepted } from "../../adapter/command-refusal.ts"
import { pushedValuesOf } from "../../adapter/pushed-value.ts"
import type { TaskIntakeQueue } from "../core/task-intake-queue.ts"

export type TaskIntakeProcedurePorts = { readonly taskIntake: TaskIntakeQueue }

export function taskIntakeProcedure({ taskIntake }: TaskIntakeProcedurePorts) {
  const procedure = implement(taskIntakeContract)
  return procedure.router({
    watch: procedure.watch.handler(({ signal }) => pushedValuesOf(taskIntake.subscribe, signal)),
    submit: procedure.submit.handler(({ input, errors }) =>
      refusedUnlessAccepted(Promise.resolve(taskIntake.submit(input)), errors),
    ),
    retry: procedure.retry.handler(({ input, errors }) =>
      refusedUnlessAccepted(Promise.resolve(taskIntake.retry(input.id)), errors),
    ),
    discard: procedure.discard.handler(({ input, errors }) =>
      refusedUnlessAccepted(Promise.resolve(taskIntake.discard(input.id)), errors),
    ),
  })
}
