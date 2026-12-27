// サーバが配布する受付の状態と、サーバの停止で失われた依頼を持つ store。
// 状態を書き込むのは接続（`useSessionConnection`）だけ。
// 失われた依頼を知っているのはこのページだけなので、欄が描かれていない間（サイドバーを閉じている）に届いた分も、ここで取り分ける。

import { create } from "zustand"

import type {
  TaskIntakeRequest,
  TaskIntakeRequestId,
  TaskIntakeState,
} from "../../shared/task-intake/task-intake.ts"

type TaskIntakeStoreState = {
  /** 届くまでは無い。 */
  readonly intake?: TaskIntakeState
  /** サーバの停止で失われた依頼（古い順）。 */
  readonly lost: readonly TaskIntakeRequest[]
  readonly receive: (next: TaskIntakeState) => void
  readonly dismissLost: (id: TaskIntakeRequestId) => void
}

export const useTaskIntake = create<TaskIntakeStoreState>()((set, get) => ({
  lost: [],
  receive: (next) => {
    const { intake, lost } = get()
    const restarted = intake !== undefined && intake.startedAt !== next.startedAt
    set({ intake: next, ...(restarted && { lost: [...lost, ...intake.requests] }) })
  },
  dismissLost: (id) => {
    set({ lost: get().lost.filter((request) => request.id !== id) })
  },
}))
