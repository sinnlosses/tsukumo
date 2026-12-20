// 検証の型のプログラムを読む段と重い段を、作業ツリーをまたいで同時に1本だけにする錠。
// 共有の git dir の下のディレクトリを `proper-lockfile` が占有し、持っている間は更新時刻を書き直し続ける。
// 持ち主の pid は見ず、更新が止まって `staleMs` たった錠だけを、落ちた持ち主の残りとして奪う。
// 持ち主が終わったとき（`exit`・`SIGTERM`・`SIGINT`）は `proper-lockfile` が錠を消す。

import { join } from "node:path"
import process from "node:process"

import { lock, unlockSync } from "proper-lockfile"

import { hasErrorCode } from "../../../src/server/core/utils/error-code.ts"
import { readGitCommonDirectory } from "../../shared/git-query.ts"

const DIRECTORY_NAME = "verification-lock"

const MINUTE_MS = 60_000

export type ExclusionOptions = {
  readonly waitLimitMs: number
  /** 更新が止まってからこれだけたつと、持ち主が落ちたとみなして奪われる。 */
  readonly staleMs: number
  readonly pollMs: number
  readonly notify: (line: string) => void
}

export type ExclusionResult =
  | { readonly kind: "occupied"; readonly release: () => void }
  | { readonly kind: "timed-out"; readonly message: string }

/** 錠の中で順に走らせる1段。錠を諦めたときは `run` を起こさず `timedOut` の値で決める。 */
export type ExclusiveStep<T> = {
  readonly run: () => Promise<T>
  readonly timedOut: (message: string) => T
}

export const DEFAULT_EXCLUSION_OPTIONS = {
  waitLimitMs: 30 * MINUTE_MS,
  staleMs: 15 * MINUTE_MS,
  pollMs: 2_000,
  notify: (line) => process.stdout.write(`${line}\n`),
} satisfies ExclusionOptions

/** 錠のディレクトリのパス（git の共通 dir の中）。 */
export function verificationLockDirectory(root: string): string {
  return join(readGitCommonDirectory(root), DIRECTORY_NAME)
}

/** 波の中の組は同時に、組の中の段は1つずつ起こす。 */
export type ExclusiveWave<T> = readonly (readonly ExclusiveStep<T>[])[]

/**
 * 錠を1回占有し、前の波の段が全部決まって（reject も含む）から次の波を起こす。
 * 段ごとの Promise は、その段が終わった時点で決まる。全部の段が決まったら解放する。
 * 次の波は返した段の Promise そのものの決着を待つので、呼んだ側がそれに付けた後続は次の波の段より先に走る。
 */
export function runWavesExclusively<T>(
  directory: string,
  options: ExclusionOptions,
  waves: readonly ExclusiveWave<T>[],
): readonly (readonly (readonly Promise<T>[])[])[] {
  const occupied = occupyExclusion(directory, options)
  const results = waves.reduce<readonly (readonly (readonly Promise<T>[])[])[]>((started, wave) => {
    const gate = Promise.allSettled(started.at(-1)?.flat() ?? []).then(() => occupied)
    return [...started, startWave(wave, gate)]
  }, [])
  void occupied.then(
    (exclusion) => {
      if (exclusion.kind === "occupied") {
        void Promise.allSettled(results.flat(2)).then(() => exclusion.release())
      }
    },
    () => undefined,
  )
  return results
}

/** 錠を占有するまで待つ。待ちが上限を超えたら占有せず、ディレクトリも消さずに諦める。 */
export async function occupyExclusion(
  directory: string,
  options: ExclusionOptions,
): Promise<ExclusionResult> {
  const lockOptions = {
    lockfilePath: directory,
    realpath: false,
    stale: options.staleMs,
    update: Math.floor(options.staleMs / 2),
    onCompromised: () =>
      options.notify(
        "検証の錠の更新ができず、錠を奪われた可能性がある。ほかの検証と重なっているかもしれない",
      ),
  }
  const waitLimitMinutes = Math.round(options.waitLimitMs / MINUTE_MS)
  try {
    await lock(directory, { ...lockOptions, retries: 0 })
  } catch (error) {
    if (!hasErrorCode(error, "ELOCKED")) {
      throw error
    }
    options.notify(`ほかの検証が終わるのを待っている（最大 ${waitLimitMinutes} 分）`)
    try {
      await lock(directory, {
        ...lockOptions,
        retries: {
          retries: Math.ceil(options.waitLimitMs / options.pollMs),
          factor: 1,
          minTimeout: options.pollMs,
          maxTimeout: options.pollMs,
        },
      })
    } catch (retryError) {
      if (!hasErrorCode(retryError, "ELOCKED")) {
        throw retryError
      }
      return {
        kind: "timed-out",
        message: `ほかの検証が ${waitLimitMinutes} 分たっても終わらないので、錠を占有せずに諦める。持ち主がもういないなら ${directory} を消す`,
      }
    }
  }
  return { kind: "occupied", release: releaseOnce(directory) }
}

/** 前の段の Promise が決まってから次の段を起こす。前の段の reject は次の段へ伝わる。 */
export function runInSeries<T>(steps: readonly (() => Promise<T>)[]): readonly Promise<T>[] {
  return steps.reduce<readonly Promise<T>[]>((started, step) => {
    const previous: Promise<unknown> = started.at(-1) ?? Promise.resolve()
    return [...started, previous.then(step)]
  }, [])
}

function startWave<T>(
  wave: ExclusiveWave<T>,
  exclusion: Promise<ExclusionResult>,
): readonly (readonly Promise<T>[])[] {
  return wave.map((steps) =>
    runInSeries(
      steps.map((step) => async () => {
        const result = await exclusion
        return result.kind === "occupied" ? step.run() : step.timedOut(result.message)
      }),
    ),
  )
}

/** 2回目からは何もしない。解放のあとに別の1本が占有したディレクトリを消さないため。 */
function releaseOnce(directory: string): () => void {
  let released = false
  return () => {
    if (released) {
      return
    }
    released = true
    unlockSync(directory, { lockfilePath: directory, realpath: false })
  }
}
