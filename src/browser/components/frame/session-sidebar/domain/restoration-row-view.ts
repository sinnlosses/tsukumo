// 保存から戻す途中か、戻せなかったセッションの行に出す字。

import type {
  RestorationFailure,
  SessionRestoration,
} from "../../../../../shared/session/session-restoration.ts"

export type RestorationRowView = {
  readonly status: "starting" | "failed"
  readonly label: string
  readonly note: string
}

const FAILURE_NOTES = {
  "cwd-missing": "作業ディレクトリが無い",
  occupied: "この会話は別のウィンドウで使用中",
  "record-missing": "会話の記録が無い",
  "launch-failed": "セッションを起こせなかった",
} as const satisfies Record<RestorationFailure, string>

export function restorationRowViewOf({ state }: SessionRestoration): RestorationRowView {
  switch (state.kind) {
    case "restoring":
      return { status: "starting", label: "戻している", note: "前の会話の記録を読んでいる…" }
    case "failed":
      return { status: "failed", label: "失敗", note: FAILURE_NOTES[state.reason] }
  }
}
