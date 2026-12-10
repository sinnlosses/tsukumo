// セッションの占有ファイルを `$TSUKUMO_HOME/session-claim/<pid>.json` に書き置き、ほかの tsukumo の占有ファイルを読む。
// darwin では、占有ファイルを持つあいだ隣の錠前（`<pid>.lock`）を持ち主が握り続ける。持ち主が終わると（SIGKILL でも）カーネルが解く。
// 占有ファイルが生きているかは、そのプロセスが生きているか（`isProcessAlive`）と、錠前を握る者がいるかで決める。
// 錠前が無い（錠前を書かない版の印）・確かめられないときは、そのプロセスが生きているかだけで決める。

import { closeSync, constants, mkdirSync, openSync, rmSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import process from "node:process"

import type { SessionId } from "../../../shared/session/session-id.ts"
import { writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"
import {
  readSessionClaimRecord,
  type SessionClaimRecord,
  type SessionClaimStore,
} from "../core/session/session-claim.ts"
import { isProcessAlive } from "./process-alive.ts"

/** 占有ファイルの名前（`<pid>.json`）。 */
const CLAIM_FILE_NAME = /^\d+\.json$/u

/** darwin の `<sys/fcntl.h>` の値。node の `fs.constants` に無く、ほかの OS の open はこのビットを無視する。 */
const O_SHLOCK = 0x10
const O_EXLOCK = 0x20

/** 占有ファイルの保存先と、自分として扱う pid。 */
export type SessionClaimPlace = {
  readonly dir: string
  readonly ownPid: number
}

/** 書く側の錠前。占有ファイルがあるあいだは `held` で、fd を閉じない。 */
type OwnLock = { readonly kind: "free" } | { readonly kind: "held"; readonly fd: number }

/**
 * このプロセスの占有ファイルの書き置き。書けなかった失敗は投げずに `reportFailure` へ渡す。
 * 1プロセスに1つだけ作る（錠前は待つ形で握るので、同じプロセスの2つ目は1つ目を待ち続ける）。
 */
export function createSessionClaimFile(options: {
  readonly place: SessionClaimPlace
  readonly reportFailure: (error: unknown) => void
}): SessionClaimStore {
  const { place } = options
  const path = claimPath(place.dir, place.ownPid)
  let lock: OwnLock = { kind: "free" }

  const holdLock = (): void => {
    if (lock.kind === "held" || !locksWork()) {
      return
    }
    try {
      const fd = openSync(lockPathOf(path), constants.O_RDWR | constants.O_CREAT | O_EXLOCK)
      lock = { kind: "held", fd }
    } catch (error) {
      options.reportFailure(error)
    }
  }

  const releaseLock = (): void => {
    if (lock.kind === "free") {
      return
    }
    rmSync(lockPathOf(path), { force: true })
    closeSync(lock.fd)
    lock = { kind: "free" }
  }

  return {
    // 錠前は占有ファイルを書く前に握り、占有ファイルを消してから放す。逆にすると、読む側が生きた占有ファイルを古いと誤る。
    write: (sessionIds) => {
      try {
        if (sessionIds.length === 0) {
          rmSync(path, { force: true })
          releaseLock()
          return
        }
        mkdirSync(place.dir, { recursive: true })
        holdLock()
        const record: SessionClaimRecord = { pid: place.ownPid, sessionIds }
        writeFileAtomic(path, JSON.stringify(record))
      } catch (error) {
        options.reportFailure(error)
      }
    },
    readOthers: () => readOccupiedSessionIds(place),
  }
}

/** 既定の保存先（ホームの下）と、このプロセスの pid。 */
export function defaultSessionClaimPlace(): SessionClaimPlace {
  return { dir: tsukumoHomePath("sessionClaim"), ownPid: process.pid }
}

/**
 * 生きているほかの tsukumo が占有ファイルに書いたセッションのID。
 * もういないプロセスの占有ファイルと、錠前を握る者がいない（PID がほかのプロセスに使い回された）占有ファイルは、錠前ごと消して捨てる。
 * 別の利用者のプロセス（`EPERM`）の占有ファイルは生きている占有として数え、消さない。
 * 保存先が無い・読めないときは空。
 */
export async function readOccupiedSessionIds(
  place: SessionClaimPlace,
): Promise<readonly SessionId[]> {
  // 保存先がまだ無い・読めないのは、占有が無いのと同じ
  const names = await readdir(place.dir).catch(() => [])
  const records = await Promise.all(
    names
      .filter((name) => CLAIM_FILE_NAME.test(name))
      .map((name) => readClaimFile(join(place.dir, name))),
  )
  return records
    .flatMap((claim) => (claim === undefined || claim.record.pid === place.ownPid ? [] : [claim]))
    .filter((claim) => isAlive(claim))
    .flatMap((claim) => claim.record.sessionIds)
}

function claimPath(dir: string, pid: number): string {
  return join(dir, `${String(pid)}.json`)
}

function lockPathOf(claimFilePath: string): string {
  return claimFilePath.replace(/\.json$/u, ".lock")
}

/** open の `O_SHLOCK`・`O_EXLOCK` が効くのは darwin だけ。 */
function locksWork(): boolean {
  return process.platform === "darwin"
}

type ClaimFile = { readonly path: string; readonly record: SessionClaimRecord }

async function readClaimFile(path: string): Promise<ClaimFile | undefined> {
  try {
    const record = readSessionClaimRecord(JSON.parse(await readFile(path, "utf8")))
    return record === undefined ? undefined : { path, record }
  } catch {
    // 読めない・壊れた印のファイルは、印なしとして扱う
    return undefined
  }
}

/** 持ち主の tsukumo がまだ居るか。もういなければ占有ファイルと錠前を消す。 */
function isAlive(claim: ClaimFile): boolean {
  if (!isProcessAlive(claim.record.pid)) {
    removeStaleClaim(claim.path)
    return false
  }
  return !removeIfLockReleased(claim.path)
}

/**
 * 錠前を握る者がいなければ（PID がほかのプロセスに使い回された）、占有ファイルと錠前を消して true。
 * 錠前を開いたまま消す。同じ PID で起きた tsukumo は錠前を握るまで占有ファイルを書けないので、その占有ファイルを消さない。
 */
function removeIfLockReleased(claimFilePath: string): boolean {
  if (!locksWork()) {
    return false
  }
  try {
    const fd = openSync(
      lockPathOf(claimFilePath),
      constants.O_RDONLY | O_SHLOCK | constants.O_NONBLOCK,
    )
    removeStaleClaim(claimFilePath)
    closeSync(fd)
    return true
  } catch {
    // 持ち主が握っている（EAGAIN）か、錠前が無い・開けずに確かめられない。どれもプロセスが生きているかだけで決める
    return false
  }
}

/** 消せなくても読むのは止めない（次に読む側がまた消しにくる）。 */
function removeStaleClaim(claimFilePath: string): void {
  try {
    rmSync(claimFilePath, { force: true })
    rmSync(lockPathOf(claimFilePath), { force: true })
  } catch {
    // 消せなかった占有ファイルも、生きていないので数えない。
  }
}
