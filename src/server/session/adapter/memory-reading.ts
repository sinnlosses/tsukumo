// 物理メモリの総量と空きを `sysctl` で読む関数。例外を投げず、読めなければ `unread` を返す。
// `os.freemem()` は macOS では空きページだけを返し、キャッシュなどの解放できる分が入らない。

import { execFile } from "node:child_process"

import { type MemoryReading, parseMemoryReading } from "../core/session-budget.ts"

const SYSCTL_TIMEOUT_MS = 5000

export function readMemory(): Promise<MemoryReading> {
  return new Promise((resolve) => {
    execFile(
      "sysctl",
      ["-n", "hw.memsize", "kern.memorystatus_level"],
      { timeout: SYSCTL_TIMEOUT_MS, encoding: "utf8" },
      (error, stdout) => {
        resolve(error === null ? parseMemoryReading(stdout) : { kind: "unread" })
      },
    )
  })
}
