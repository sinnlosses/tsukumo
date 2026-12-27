// 受付の手続きの契約。
// どのセッションの状態でも断らないので `meta` を持たず、番号のヘッダで1件へ向ける束（`commandContract`）にも入れない。

import { eventIterator, oc, type } from "@orpc/contract"
import { z } from "zod"

import { COMMAND_ERRORS } from "../command.ts"
import { sessionSlotSchema } from "../session/session-slot.ts"
import {
  MAX_TASK_INTAKE_TEXT_LENGTH,
  type TaskIntakeState,
  taskIntakeRequestIdSchema,
} from "../task-intake/task-intake.ts"

const requestInput = z.object({ id: taskIntakeRequestIdSchema })

export const taskIntakeContract = {
  /** 受付の状態の全体。最初に1回、以後は変化のたびに流れる。 */
  watch: oc.output(eventIterator(type<TaskIntakeState>())),
  /** 受理の可否だけをすぐ返し、登録の完了は待たない。作業先がいまの候補に無ければ断る。 */
  submit: oc
    .errors(COMMAND_ERRORS)
    .input(
      z.object({
        text: z.string().min(1).max(MAX_TASK_INTAKE_TEXT_LENGTH),
        workplace: z.object({ home: z.string().min(1), workRepo: z.string().min(1).optional() }),
        /** 送信のときに選択していたセッションの番号。 */
        voiceSlot: sessionSlotSchema,
      }),
    )
    .output(z.void()),
  /** 失敗した依頼をやり直す。失敗していない依頼は断る。 */
  retry: oc.errors(COMMAND_ERRORS).input(requestInput).output(z.void()),
  /** 失敗した依頼を除去する。失敗していない依頼は断る。 */
  discard: oc.errors(COMMAND_ERRORS).input(requestInput).output(z.void()),
}
