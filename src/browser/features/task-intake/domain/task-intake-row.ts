// 受付の欄の、登録が完了していない依頼の行。

import type {
  TaskIntakeFailure,
  TaskIntakeRequest,
} from "../../../../shared/task-intake/task-intake.ts"

/** `lost` はサーバの停止で失われた依頼で、サーバに持ち主がいない。 */
export type TaskIntakeRow =
  | { readonly kind: "working"; readonly request: TaskIntakeRequest }
  | { readonly kind: "failed"; readonly request: TaskIntakeRequest; readonly notice: string }
  | { readonly kind: "lost"; readonly request: TaskIntakeRequest; readonly notice: string }

const FAILURE_CAUSES = {
  "not-written": "原稿を作成できなかった",
  "workflow-missing": "tw が見つからない",
  refused: "tw が登録を拒否した",
  "timed-out": "時間内に完了しなかった",
} as const satisfies Record<TaskIntakeFailure, string>

/** 送信の順。失われた依頼は前のサーバの分なので先に置く。 */
export function taskIntakeRowsOf(
  requests: readonly TaskIntakeRequest[],
  lost: readonly TaskIntakeRequest[],
): readonly TaskIntakeRow[] {
  return [
    ...lost.map((request) => ({
      kind: "lost" as const,
      request,
      notice: noticeOf("サーバが停止した"),
    })),
    ...requests.map((request): TaskIntakeRow => {
      const { progress } = request
      return progress.kind === "working"
        ? { kind: "working", request }
        : { kind: "failed", request, notice: noticeOf(FAILURE_CAUSES[progress.reason]) }
    }),
  ]
}

/** 欄を閉じたまま出す件数。失われた依頼は失敗に数える。 */
export function taskIntakeCountsOf(rows: readonly TaskIntakeRow[]): {
  readonly working: number
  readonly failed: number
} {
  const working = rows.filter((row) => row.kind === "working").length
  return { working, failed: rows.length - working }
}

const noticeOf = (cause: string): string => `ドラフトにできなかった（${cause}）`
