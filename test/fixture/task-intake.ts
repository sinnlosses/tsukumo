import type { TaskIntakeQueue } from "../../src/server/task-intake/core/task-intake-queue.ts"
import {
  isTaskIntakeRequestId,
  type TaskIntakeRequestId,
} from "../../src/shared/task-intake/task-intake.ts"

/** 受付の依頼の番号として通る文字列を検査済みの型にする。通らない文字列を渡したテストの書き間違いは throw で落とす。 */
export function checkedTaskIntakeRequestId(value: string): TaskIntakeRequestId {
  if (!isTaskIntakeRequestId(value)) {
    throw new Error(`受付の依頼の番号として通らない: ${value}`)
  }
  return value
}

/** 受付の手続きを呼ばないテストに渡すキュー。 */
export const UNUSED_TASK_INTAKE: TaskIntakeQueue = {
  subscribe: () => {
    throw new Error("受付の購読は使わない")
  },
  setWorkplaces: () => {
    throw new Error("受付の作業先の差し替えは使わない")
  },
  submit: () => {
    throw new Error("受付の送信は使わない")
  },
  retry: () => {
    throw new Error("受付の再試行は使わない")
  },
  discard: () => {
    throw new Error("受付の破棄は使わない")
  },
  workingCount: () => {
    throw new Error("受付の件数は使わない")
  },
}
