// 持ち主のプロセスが握り続ける錠前のファイル。持ち主が終わると（SIGKILL でも）カーネルが解く。
// 効くのは darwin だけで、ほかの OS の open はこのビットを無視する。

import { closeSync, constants, openSync } from "node:fs"
import process from "node:process"

import { hasErrorCode } from "../../core/utils/error-code.ts"

/** darwin の `<sys/fcntl.h>` の値。node の `fs.constants` に無い。 */
const O_SHLOCK = 0x10
const O_EXLOCK = 0x20

export function ownerLocksWork(): boolean {
  return process.platform === "darwin"
}

/** 錠前を握れるまで待って握る。返す fd を閉じるまで握り続ける。 */
export function holdOwnerLock(path: string): number {
  return openSync(path, constants.O_RDWR | constants.O_CREAT | O_EXLOCK)
}

/** 錠前を待たずに握る。返す fd を閉じるまで握り続ける。ほかの者が握っていれば undefined。 */
export function tryHoldOwnerLock(path: string): number | undefined {
  try {
    return openSync(path, constants.O_RDWR | constants.O_CREAT | O_EXLOCK | constants.O_NONBLOCK)
  } catch (error) {
    if (hasErrorCode(error, "EAGAIN")) {
      return undefined
    }
    throw error
  }
}

/**
 * 錠前を握った親から継いだ fd を握り直す。返す fd を閉じるまで、親が終わっても握り続ける。
 * 継いだ fd のままにすると、このプロセスが起こす子へも伝わり、子が残るあいだ錠前が解けない。
 */
export function adoptOwnerLock(inheritedFd: number): number {
  const held = openSync(`/dev/fd/${String(inheritedFd)}`, constants.O_RDWR)
  closeSync(inheritedFd)
  return held
}

/** `unknown` は、錠前が無い・開けない・錠前の効かない OS で、握る者がいるかを確かめられない。 */
export type OwnerLockState = "held" | "released" | "unknown"

/** 錠前を握る者がいるかを調べる。`whileReleased` は、いなかったときに、ほかの者が握れないあいだに呼ぶ。 */
export function inspectOwnerLock(path: string, whileReleased?: () => void): OwnerLockState {
  const shared = ownerLocksWork() ? openShared(path) : "unknown"
  if (typeof shared === "string") {
    return shared
  }
  try {
    whileReleased?.()
  } finally {
    closeSync(shared)
  }
  return "released"
}

function openShared(path: string): number | "held" | "unknown" {
  try {
    return openSync(path, constants.O_RDONLY | O_SHLOCK | constants.O_NONBLOCK)
  } catch (error) {
    return hasErrorCode(error, "EAGAIN") ? "held" : "unknown"
  }
}
