// セッションの占有ファイルを `$TSUKUMO_HOME/session-claim/<pid>.json` に書き置き、ほかの tsukumo の占有ファイルを読む。
// darwin では、占有ファイルを持つあいだ隣の錠前（`<pid>.lock`）を持ち主が握り続ける。持ち主が終わると（SIGKILL でも）カーネルが解く。
// 占有ファイルが生きているかは、そのプロセスが生きているか（`isProcessAlive`）と、錠前を握る者がいるかで決める。
// 錠前が無い（錠前を書かない版の印）・確かめられないときは、そのプロセスが生きているかだけで決める。

import { closeSync, mkdirSync, rmSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import process from "node:process"

import { isDefined } from "remeda"

import type { SessionId } from "../../../shared/session/session-id.ts"
import { writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { holdOwnerLock, inspectOwnerLock, ownerLocksWork } from "../../adapter/lib/owner-lock.ts"
import { isProcessAlive } from "../../adapter/lib/process-alive.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"
import {
  readSessionClaimRecord,
  type SessionClaimRecord,
  type SessionClaimStore,
} from "../core/session/session-claim.ts"

/** 占有ファイルの名前（`<pid>.json`）。 */
const CLAIM_FILE_NAME = /^\d+\.json$/u

/** 占有ファイルの保存先と、自分として扱う pid。 */
export type SessionClaimPlace = {
  readonly dir: string
  readonly ownPid: number
  /** 占有を合わせて読むだけの、ほかのホームの保存先。古い占有ファイルも消さない。 */
  readonly readOnlyDir?: string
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
    if (lock.kind === "held" || !ownerLocksWork()) {
      return
    }
    try {
      lock = { kind: "held", fd: holdOwnerLock(lockPathOf(path)) }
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

/** 既定の保存先（ホームの下）と、このプロセスの pid。`baseHome` を渡すと、そのホームの占有も読むだけで合わせる。 */
export function defaultSessionClaimPlace(baseHome?: string): SessionClaimPlace {
  return {
    dir: tsukumoHomePath("sessionClaim"),
    ownPid: process.pid,
    ...(baseHome === undefined ? {} : { readOnlyDir: tsukumoHomePath("sessionClaim", baseHome) }),
  }
}

/**
 * 生きているほかの tsukumo が占有ファイルに書いたセッションのID。
 * もういないプロセスの占有ファイルと、錠前を握る者がいない（PID がほかのプロセスに使い回された）占有ファイルは、錠前ごと消して捨てる（`readOnlyDir` のものは消さずに除く）。
 * 別の利用者のプロセス（`EPERM`）の占有ファイルは生きている占有として数え、消さない。
 * 保存先が無い・読めないときは空。
 */
export async function readOccupiedSessionIds(
  place: SessionClaimPlace,
): Promise<readonly SessionId[]> {
  const [own, borrowed] = await Promise.all([
    readClaimFiles(place.dir),
    place.readOnlyDir === undefined ? [] : readClaimFiles(place.readOnlyDir),
  ])
  return [
    ...own.filter((claim) => isOthersAlive(claim, place.ownPid, removeStaleClaim)),
    ...borrowed.filter((claim) => isOthersAlive(claim, place.ownPid, () => {})),
  ].flatMap((claim) => claim.record.sessionIds)
}

async function readClaimFiles(dir: string): Promise<readonly ClaimFile[]> {
  // 保存先がまだ無い・読めないのは、占有が無いのと同じ
  const names = await readdir(dir).catch(() => [])
  const claims = await Promise.all(
    names
      .filter((name) => CLAIM_FILE_NAME.test(name))
      .map((name) => readClaimFile(join(dir, name))),
  )
  return claims.filter(isDefined)
}

function claimPath(dir: string, pid: number): string {
  return join(dir, `${String(pid)}.json`)
}

function lockPathOf(claimFilePath: string): string {
  return claimFilePath.replace(/\.json$/u, ".lock")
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

/**
 * 自分でない持ち主の tsukumo がまだ居るか。もう居なければ `handleStale` に占有ファイルのパスを渡す。
 * 錠前を握る者がいない（PID がほかのプロセスに使い回された）ときは、錠前を開いたまま渡す。
 * 同じ PID で起きた tsukumo は錠前を握るまで占有ファイルを書けないので、その占有ファイルを消さずに済む。
 */
function isOthersAlive(
  claim: ClaimFile,
  ownPid: number,
  handleStale: (claimFilePath: string) => void,
): boolean {
  if (claim.record.pid === ownPid) {
    return false
  }
  if (!isProcessAlive(claim.record.pid)) {
    handleStale(claim.path)
    return false
  }
  const lock = inspectOwnerLock(lockPathOf(claim.path), () => {
    handleStale(claim.path)
  })
  return lock !== "released"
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
