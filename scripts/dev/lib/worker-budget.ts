// 検証の単体と E2E のフェーズに配る worker の数を、重いフェーズを起こす直前の空きメモリから決める。
// 上限は CPU からの数（設定の `maxWorkers: "40%"` を2つ並べた予算の半分）。
// 重いフェーズは作業ツリーをまたいで1本ずつ走るので（`verificationLockDirectory`）、空きと CPU はほかの検証と分け合わない。

import { clamp, sumBy } from "remeda"

export type MemoryReading =
  | { readonly kind: "read"; readonly availablePercent: number; readonly totalBytes: number }
  | { readonly kind: "unread" }

export type HeavyWorkers = { readonly test: number; readonly e2e: number }

type HeavyStageName = "test" | "test:e2e"

const STAGE_COUNT = 2
const SHARE_OF_CORES = 0.4
/** 総メモリのうち検証の worker に使わず残す割合（%）。 */
const RESERVED_PERCENT = 33
const GIB = 1024 ** 3
/** worker 1つが空きとスワップの和を減らす量。 */
const BYTES_PER_WORKER = {
  test: 1.9 * GIB,
  "test:e2e": 0.4 * GIB,
} as const satisfies Record<HeavyStageName, number>
const STAGE_LABEL = {
  test: "単体",
  "test:e2e": "E2E",
} as const satisfies Record<HeavyStageName, string>

/** `sysctl -n kern.memorystatus_level` の出力を読む。0〜100 の整数でなければ `unread`。 */
export function parseMemoryReading(sysctlOutput: string, totalBytes: number): MemoryReading {
  const text = sysctlOutput.trim()
  const availablePercent = Number(text)
  return /^\d+$/.test(text) && availablePercent <= 100
    ? { kind: "read", availablePercent, totalBytes }
    : { kind: "unread" }
}

/**
 * 走る重いフェーズに同じ数の worker を配り、決めた数と決めた元の1行を返す。
 * `override`（`TSUKUMO_CHECK_WORKER_BUDGET`）が正の整数なら空きを使わず、その半分（最小 1）にする。
 */
export function decideHeavyWorkers(input: {
  readonly cores: number
  readonly override?: string
  readonly memory: MemoryReading
  readonly heavy: readonly HeavyStageName[]
}): { readonly workers: HeavyWorkers; readonly line: string } {
  const decided = decideCount(input)
  const counts = input.heavy.map((name) => `${STAGE_LABEL[name]} ${decided.count}`).join("・")
  return {
    workers: { test: decided.count, e2e: decided.count },
    line: `worker ${counts}（${decided.source}）`,
  }
}

function decideCount(input: Parameters<typeof decideHeavyWorkers>[0]): {
  readonly count: number
  readonly source: string
} {
  const override = Number(input.override)
  if (Number.isInteger(override) && override > 0) {
    return {
      count: Math.max(1, Math.floor(override / STAGE_COUNT)),
      source: `TSUKUMO_CHECK_WORKER_BUDGET=${override}`,
    }
  }
  const ceiling = Math.max(1, Math.round(input.cores * SHARE_OF_CORES))
  if (input.memory.kind === "unread") {
    return { count: ceiling, source: `空きを読めない・CPU ${input.cores} コア` }
  }
  const { availablePercent, totalBytes } = input.memory
  const spareBytes = ((availablePercent - RESERVED_PERCENT) / 100) * totalBytes
  const bytesPerWorker = sumBy(input.heavy, (name) => BYTES_PER_WORKER[name])
  return {
    count: clamp(Math.floor(spareBytes / bytesPerWorker), { min: 1, max: ceiling }),
    source: `空き ${availablePercent}%`,
  }
}
