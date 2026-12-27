// サーバの終了。シグナル・端末の頼み（`POST /resident` の `stop`）・ページの手続き（`stopServer`）が、同じ1つを始める。

import process from "node:process"
import { setTimeout as delay } from "node:timers/promises"

import type { SessionManager } from "../server/session/core/session-manager-port.ts"
import type { SessionRegistry } from "../server/session/core/session-registry.ts"
import type { InstancePlace } from "./instance-place.ts"
import type { StartupAssembly } from "./startup-assembly.ts"
import type { WiredUsageLogs } from "./usage.ts"
import type { WiredWorktree } from "./worktree.ts"

/** セッションを閉じ終えるまでと、記録を閉じ終えるまでの、それぞれの待ちの上限。過ぎたら待たずに進む。 */
const CLOSE_TIMEOUT_MS = 2_000

export type ServerShutdown = {
  /**
   * 終了を始める。効くのは最初の1回だけで、あとから渡した終了コードは無視する。
   * 頼んだ側が答えを受け取れるよう、いま受けている要求に答えてから進める。
   */
  readonly begin: (exitCode: number) => void
  readonly isStopping: () => boolean
  /** 終わるときに閉じるビューを1つ渡す。 */
  readonly closeViewAtEnd: (close: () => Promise<unknown>) => void
}

export function createServerShutdown(options: {
  readonly startup: {
    readonly sessions: Pick<
      SessionRegistry<{ readonly manager: Pick<SessionManager, "close"> }>,
      "entries"
    >
    readonly worktree: Pick<WiredWorktree, "stopCommands">
    readonly usageLogs: Pick<WiredUsageLogs, "closeAll">
  }
  readonly place: Pick<InstancePlace, "withdraw">
  /** セッションレジストリの保存を、いまの姿を書いて止める。 */
  readonly stopSavingRegistry: () => void
}): ServerShutdown {
  const { startup, place, stopSavingRegistry } = options
  let stopping = false
  let closeView: (() => Promise<unknown>) | undefined = undefined

  // 保存を最初に止め、閉じている途中の姿を書かせない。
  // 所在をその次に消し、終わりかけのサーバへ新しい頼みを送らせない。
  const stop = async (exitCode: number): Promise<void> => {
    try {
      stopSavingRegistry()
      place.withdraw()
      startup.worktree.stopCommands()
      // レジストリから外すと、開いているタブが接続の切断より先に0件の一覧を受け取り、会話の画面を消す。
      await withinTimeout(
        Promise.allSettled(startup.sessions.entries().map(({ entry }) => entry.manager.close())),
      )
      await withinTimeout(startup.usageLogs.closeAll())
      await closeView?.()
    } finally {
      process.exit(exitCode)
    }
  }

  return {
    begin: (exitCode) => {
      if (stopping) {
        return
      }
      stopping = true
      setImmediate(() => {
        void stop(exitCode)
      })
    },
    isStopping: () => stopping,
    closeViewAtEnd: (close) => {
      closeView = close
    },
  }
}

/**
 * 割り込み（Ctrl-C）・終了要求・端末を閉じたとき（SIGHUP）に終了を始める。始めないと claude の子プロセスが残る。
 * 未処理の拒否は記録して続け、未処理の例外は記録してから同じ終わり方をする。
 */
export function beginShutdownOnSignal(
  shutdown: Pick<ServerShutdown, "begin">,
  reportFailure: StartupAssembly["reportFailure"],
): void {
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      shutdown.begin(0)
    })
  }
  process.on("unhandledRejection", (reason) => {
    reportFailure({ feature: "process", place: "unhandled-rejection" }, reason)
  })
  process.on("uncaughtException", (error) => {
    reportFailure({ feature: "process", place: "uncaught-exception" }, error)
    shutdown.begin(1)
  })
}

async function withinTimeout(closing: Promise<unknown>): Promise<void> {
  await Promise.race([closing, delay(CLOSE_TIMEOUT_MS)])
}
