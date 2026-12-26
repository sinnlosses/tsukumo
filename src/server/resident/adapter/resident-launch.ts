// 常駐のサーバを、打った端末から切り離して起動する。
// 自分のプロセスグループを持たせ、標準出力と標準エラーをログへ向けるので、端末を閉じても止まらない。

import { spawn } from "node:child_process"
import { closeSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { todayLocalDateKey } from "../../adapter/local-time.ts"
import type { LaunchedProcess } from "../core/entry-step.ts"
import { openServerLog, pruneServerLogs } from "./server-log.ts"

/** 常駐のサーバとして起動する内部の引数。 */
export const RESIDENT_SERVER_FLAG = "--resident-server"

export type LaunchedServer = {
  readonly logPath: string
  readonly standing: () => Exclude<LaunchedProcess, "none">
}

/**
 * プロセスの cwd はチェックアウトの根にする。
 * 打った場所にすると、あとで片付ける作業ツリーがサーバの cwd になりうる。
 */
export function launchResidentServer(options: {
  readonly checkoutRoot: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly logDir: string
  readonly now: () => number
}): LaunchedServer {
  pruneServerLogs(options.logDir, todayLocalDateKey(options.now))
  const log = openServerLog(options.logDir, options.now())
  const child = spawn(
    process.execPath,
    [join(options.checkoutRoot, "src", "cli.ts"), RESIDENT_SERVER_FLAG],
    {
      cwd: options.checkoutRoot,
      env: { ...options.env },
      detached: true,
      stdio: ["ignore", log.fd, log.fd],
    },
  )
  closeSync(log.fd)
  child.unref()

  let ended = false
  child.once("exit", () => {
    ended = true
  })
  child.once("error", () => {
    ended = true
  })
  return { logPath: log.path, standing: () => (ended ? "exited" : "alive") }
}
