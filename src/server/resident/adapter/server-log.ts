// 常駐のサーバの標準出力と標準エラーのログ。起動1回ごとに `server-log/` へ1ファイル。

import { mkdirSync, openSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { isMissingFileError } from "../../adapter/lib/missing-file-error.ts"
import { readOptionalFile } from "../../adapter/lib/optional-file.ts"
import { localDateKey, localPlainDateTimeAt } from "../../adapter/local-time.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"

const SERVER_LOG_FILE_MODE = 0o600
const SERVER_LOG_RETENTION_DAYS = 7

/** 先頭が、開いたローカルの日付と時刻。 */
const SERVER_LOG_NAME = /^\d{4}-\d{2}-\d{2}T\d{6}-\d+\.log$/u

/** ログの置き場（ホームの下）。 */
export function defaultServerLogDir(): string {
  return tsukumoHomePath("serverLog")
}

/** 新しいログを利用者だけが読める権限で開く。 */
export function openServerLog(
  dir: string,
  nowMs: number,
): { readonly path: string; readonly fd: number } {
  mkdirSync(dir, { recursive: true })
  const time = localPlainDateTimeAt(nowMs)
    .toPlainTime()
    .toString({ smallestUnit: "second" })
    .replaceAll(":", "")
  const path = join(dir, `${localDateKey(nowMs)}T${time}-${String(process.pid)}.log`)
  return { path, fd: openSync(path, "a", SERVER_LOG_FILE_MODE) }
}

/** `today`（`YYYY-MM-DD`）から数えて {@link SERVER_LOG_RETENTION_DAYS} 日を過ぎたログを消す。 */
export function pruneServerLogs(dir: string, today: string): void {
  const oldestKept = Temporal.PlainDate.from(today)
    .subtract({ days: SERVER_LOG_RETENTION_DAYS })
    .toString()
  for (const name of logNames(dir)) {
    if (name.slice(0, oldestKept.length) < oldestKept) {
      rmSync(join(dir, name), { force: true })
    }
  }
}

/** ログの末尾の最大 `lineCount` 行。読めなければ空。 */
export function readServerLogTail(path: string, lineCount: number): readonly string[] {
  const text = readOptionalFile(path)?.trimEnd()
  return text === undefined || text === "" ? [] : text.split("\n").slice(-lineCount)
}

function logNames(dir: string): readonly string[] {
  try {
    return readdirSync(dir).filter((name) => SERVER_LOG_NAME.test(name))
  } catch (error) {
    if (isMissingFileError(error)) {
      return []
    }
    throw error
  }
}
