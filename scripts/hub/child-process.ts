// ハブの子のプロセス1つを起こし、出力を起動トークンを伏せてログへ書き、止める。
// 子は detached にしない。Ctrl-C と端末を閉じたときの合図は、同じプロセスグループの子にもカーネルから直に届く。

import { spawn } from "node:child_process"
import { closeSync, openSync, writeSync } from "node:fs"

import { createLineMasker } from "./hub-launch.ts"
import type { ChildPlace, HubChildEvent } from "./room-slot.ts"

/** SIGTERM から SIGKILL へ切り替えるまでの猶予。 */
const CHILD_STOP_GRACE_MS = 10_000

/** ログには伏せても子の出力が入るので、利用者だけが読める権限にする。 */
export const HUB_LOG_FILE_MODE = 0o600

/** 起こした子のプロセス1つ。準備のあいだは pid を持たず、`terminate` が準備を止めてその決着を待つ。 */
export type ChildProcessHandle = {
  readonly pid?: number
  readonly startedAt: number
  readonly hasExited: () => boolean
  /** SIGTERM、猶予のうちに終わらなければ SIGKILL。何度呼んでも同じ終わりを待つ。 */
  readonly terminate: () => Promise<void>
  readonly kill: (signal: NodeJS.Signals) => void
}

/** 子を起こし、プロセスの終わり（`exited`）と起こせなかったこと（`start-failed`）を `onEvent` へ渡す。 */
export function startChild(
  entry: string,
  env: NodeJS.ProcessEnv,
  slot: ChildPlace,
  onEvent: (event: Extract<HubChildEvent, { readonly kind: "exited" | "start-failed" }>) => void,
): ChildProcessHandle {
  // 準備の出力が先に書かれていることがあるので追記で開く（子の番号は起こすたびに新しい）。
  const log = openSync(slot.logPath, "a", HUB_LOG_FILE_MODE)
  const child = spawn(entry, [], { stdio: ["ignore", "pipe", "pipe"], env, cwd: slot.cwd })
  const maskers = [child.stdout, child.stderr].map((stream) => {
    const masker = createLineMasker()
    stream.setEncoding("utf8")
    stream.on("data", (chunk: string) => {
      writeSync(log, masker.push(chunk))
    })
    return masker
  })
  const { promise: ended, resolve: end } = Promise.withResolvers<void>()
  let exited = false
  let terminated: Promise<void> | undefined

  child.once("exit", () => {
    exited = true
    end()
    onEvent({ kind: "exited" })
  })
  // 起こせなかった子には exit が来ず、error のあとに close だけが来る。
  child.on("error", (error) => {
    if (child.pid === undefined) {
      writeSync(log, `起こせなかった: ${error.message}\n`)
      onEvent({ kind: "start-failed", reason: "spawn-error" })
    }
  })
  child.once("close", () => {
    for (const masker of maskers) {
      writeSync(log, masker.flush())
    }
    closeSync(log)
    end()
  })

  return {
    ...(child.pid === undefined ? {} : { pid: child.pid }),
    startedAt: performance.now(),
    hasExited: () => exited,
    kill: (signal) => {
      child.kill(signal)
    },
    terminate: () => {
      terminated ??= terminate()
      return terminated
    },
  }

  async function terminate(): Promise<void> {
    child.kill("SIGTERM")
    const escalation = setTimeout(() => {
      child.kill("SIGKILL")
    }, CHILD_STOP_GRACE_MS)
    await ended
    clearTimeout(escalation)
  }
}
