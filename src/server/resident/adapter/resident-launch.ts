// 常駐のサーバを、打った端末から切り離して起動する。
// 自分のプロセスグループを持たせ、標準出力と標準エラーをログへ向けるので、端末を閉じても止まらない。

import { type ChildProcess, spawn } from "node:child_process"
import { closeSync } from "node:fs"
import type { Server } from "node:net"
import { join } from "node:path"
import process from "node:process"

import { todayLocalDateKey } from "../../adapter/local-time.ts"
import type { LaunchedProcess } from "../core/entry-step.ts"
import { createSuccessorInbox } from "../core/handover-message.ts"
import type { SuccessorServer } from "../core/server-handover.ts"
import { openServerLog, pruneServerLogs } from "./server-log.ts"

/** 常駐のサーバとして起動する内部の引数。 */
export const RESIDENT_SERVER_FLAG = "--resident-server"
/** 動いている常駐のサーバから引き継ぐ、後継のサーバとして起動する内部の引数。 */
export const SUCCESSOR_SERVER_FLAG = "--successor-server"

/** 後継のサーバが、前のサーバの錠前を継ぐ fd。{@link launchSuccessorServer} の `stdio` の並びの位置。 */
export const INHERITED_LOCK_FD = 4

type LaunchOptions = {
  readonly checkoutRoot: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly logDir: string
  readonly now: () => number
}

export type LaunchedServer = {
  readonly logPath: string
  readonly standing: () => Exclude<LaunchedProcess, "none">
}

export function launchResidentServer(options: LaunchOptions): LaunchedServer {
  const { child, logPath } = spawnServer(options, RESIDENT_SERVER_FLAG, [])
  let ended = false
  child.once("exit", () => {
    ended = true
  })
  child.once("error", () => {
    ended = true
  })
  return { logPath, standing: () => (ended ? "exited" : "alive") }
}

/** `lockFd` は握っている錠前の fd。 */
export function launchSuccessorServer(
  options: LaunchOptions & { readonly lockFd?: number },
): SuccessorServer<Server> {
  const { child, logPath } = spawnServer(options, SUCCESSOR_SERVER_FLAG, [
    "ipc",
    options.lockFd ?? "ignore",
  ])
  const inbox = createSuccessorInbox()
  const ended = Promise.withResolvers<void>()
  child.on("message", (message) => {
    inbox.deliver(message)
  })
  child.once("disconnect", () => {
    inbox.close("新しいサーバが途中で終わった")
  })
  child.once("exit", () => {
    inbox.close("新しいサーバが途中で終わった")
    ended.resolve()
  })
  child.on("error", (error) => {
    inbox.close(error.message)
    if (child.pid === undefined) {
      ended.resolve()
    }
  })
  return {
    logPath,
    next: inbox.next,
    send: (message, listener) => {
      child.send(message, listener, (error) => {
        if (error !== null) {
          inbox.close(error.message)
        }
      })
    },
    kill: () => {
      child.kill("SIGKILL")
      return ended.promise
    },
  }
}

/**
 * プロセスの cwd はチェックアウトの根にする。
 * 打った場所にすると、あとで片付ける作業ツリーがサーバの cwd になりうる。
 */
function spawnServer(
  options: LaunchOptions,
  flag: string,
  extraStdio: readonly ("ipc" | "ignore" | number)[],
): { readonly child: ChildProcess; readonly logPath: string } {
  pruneServerLogs(options.logDir, todayLocalDateKey(options.now))
  const log = openServerLog(options.logDir, options.now())
  const child = spawn(process.execPath, [join(options.checkoutRoot, "src", "cli.ts"), flag], {
    cwd: options.checkoutRoot,
    env: { ...options.env },
    detached: true,
    stdio: ["ignore", log.fd, log.fd, ...extraStdio],
  })
  closeSync(log.fd)
  child.unref()
  return { child, logPath: log.path }
}
