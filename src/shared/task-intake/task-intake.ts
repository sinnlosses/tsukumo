// 受付（あとでやる依頼をドラフトの課題にする機能）の状態の形。サーバが全体を配布し、画面はそれを描く。

import { z } from "zod"

import type { SessionSlot } from "../session/session-slot.ts"

/** 受付の依頼1件の番号。サーバの中だけで有効で、登録した課題の ID とは別。 */
export type TaskIntakeRequestId = string & { readonly __brand: "TaskIntakeRequestId" }

export function isTaskIntakeRequestId(value: unknown): value is TaskIntakeRequestId {
  return typeof value === "string" && value !== ""
}

export const taskIntakeRequestIdSchema = z.custom<TaskIntakeRequestId>(isTaskIntakeRequestId)

/** 依頼の文の字数の上限。 */
export const MAX_TASK_INTAKE_TEXT_LENGTH = 4000

/** 依頼を登録できる作業先の候補。 */
export type TaskIntakeWorkplace = {
  /** `.beads` を持つ本体の作業ツリー。 */
  readonly home: string
  readonly homeName: string
  /** 別リポジトリ宛てのときの、登録簿の名前。 */
  readonly workRepo?: string
  /** この候補を既定にするセッションの番号。`workRepo` を持つ候補では空。 */
  readonly slots: readonly SessionSlot[]
  /** 登録すると GitHub の Issue に掲載されるか。 */
  readonly publishesToIssue: boolean
}

/** 依頼が宛てた作業先。 */
export type TaskIntakeRequestWorkplace = Pick<TaskIntakeWorkplace, "home" | "homeName" | "workRepo">

/** 登録できなかった理由。 */
export type TaskIntakeFailure = "not-written" | "workflow-missing" | "refused" | "timed-out"

/** 登録が完了していない依頼の進行。 */
export type TaskIntakeProgress =
  | { readonly kind: "working" }
  | { readonly kind: "failed"; readonly reason: TaskIntakeFailure }

export type TaskIntakeRequest = {
  readonly id: TaskIntakeRequestId
  readonly text: string
  readonly workplace: TaskIntakeRequestWorkplace
  readonly progress: TaskIntakeProgress
}

/** 処理中の依頼の件数。失敗した依頼は数えない。 */
export function workingTaskIntakeCountOf(requests: readonly TaskIntakeRequest[]): number {
  return requests.filter((request) => request.progress.kind === "working").length
}

export type TaskIntakeState = {
  /** 受付キューを作った時刻。替わっていれば、前のキューの依頼は消失している。 */
  readonly startedAt: number
  readonly workplaces: readonly TaskIntakeWorkplace[]
  /** 登録が完了していない依頼（送信の順）。 */
  readonly requests: readonly TaskIntakeRequest[]
}
