// プロジェクトのフォルダを選ぶ macOS のダイアログ。サーバは `127.0.0.1` にだけ配信するので、操作している Mac の画面に出る。

import type { ChooseProjectFolderReply } from "../../../shared/worktree/project.ts"
import { joinRunning } from "../core/shared-read.ts"
import { type CommandEnv, runCommand } from "./command-run.ts"

// 画面から受けた値を混ぜない固定の文字列にする。`activate` は、ダイアログをほかのウィンドウの前に出す。
const SCRIPT_ARGS = [
  "-e",
  "activate",
  "-e",
  'POSIX path of (choose folder with prompt "プロジェクトのフォルダ")',
] as const

/** 開いたまま置かれたダイアログを閉じる上限。 */
const DIALOG_TIMEOUT_MS = 10 * 60 * 1000

/** 取り消しのエラー番号。`osascript` の理由の文は OS の言語で変わるので、番号で見分ける。 */
const CANCELLED_ERROR = "(-128)"

const UNAVAILABLE_REASON = {
  failed: "フォルダを選ぶダイアログを開けなかった。場所の欄にパスを入力する",
  timedOut: "フォルダを選ぶダイアログが時間切れになった",
} as const

/**
 * ダイアログを開き、閉じるまで待つ関数を作る。開いているあいだに呼ばれたら、2枚目を出さずに同じ結果を返す。
 * `signal` が鳴ったら、開いているダイアログを閉じる。
 */
export function createFolderDialog(options: {
  readonly env: CommandEnv
  readonly signal: AbortSignal
}): () => Promise<ChooseProjectFolderReply> {
  return joinRunning(() => chooseFolder(options))
}

async function chooseFolder({
  env,
  signal,
}: {
  readonly env: CommandEnv
  readonly signal: AbortSignal
}): Promise<ChooseProjectFolderReply> {
  const outcome = await runCommand("osascript", SCRIPT_ARGS, {
    cwd: "/",
    env,
    signal,
    timeoutMs: DIALOG_TIMEOUT_MS,
  })
  switch (outcome.kind) {
    case "output":
      // `POSIX path of` はフォルダに末尾の `/` を付ける。
      return { kind: "chosen", path: outcome.stdout.replace(/\n$/u, "").replace(/(?<=.)\/$/u, "") }
    case "failed":
      return outcome.reason.includes(CANCELLED_ERROR)
        ? { kind: "cancelled" }
        : { kind: "unavailable", reason: UNAVAILABLE_REASON.failed }
    case "timed-out":
      return { kind: "unavailable", reason: UNAVAILABLE_REASON.timedOut }
    case "aborted":
    case "missing":
      return { kind: "unavailable", reason: UNAVAILABLE_REASON.failed }
  }
}
