// 検証の単体と E2E のフェーズに配る worker の数を決める。
// 単体の数は空きによらず CPU からの数（設定の `maxWorkers: "40%"` を2つ並べた予算の半分）。
// E2E の数は、重いフェーズを起こす直前の空きメモリから、単体が同時に走るなら単体の量を先に引いて決める。
// 単体の `node` project は設定（`fileParallelism: false`）で worker 1つなので、ここで配る数には含まない（ADR 0158）。
// 重いフェーズは作業ツリーをまたいで1本ずつ走るので（`verificationLockDirectory`）、空きと CPU はほかの検証と分け合わない。

import { clamp } from "remeda"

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
/** 単体が同時に走るとき、E2E に配る前に空きから引く量。 */
const TEST_STAGE_BYTES = 1.6 * GIB
/** E2E の worker 1つが空きとスワップの和を減らす量。 */
const E2E_BYTES_PER_WORKER = 0.4 * GIB
/** 空きを worker 1つあたりの量で割る境目（47/48 など）で、浮動小数の誤差が数を1つ減らさないための余り。 */
const COUNT_EPSILON = 1e-9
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
 * 走る重いフェーズに worker の数を配り、決めた数と、段ごとに決めた元の1行を返す。
 * `override`（`TSUKUMO_CHECK_WORKER_BUDGET`）が正の整数なら空きを使わず、単体と E2E それぞれにその半分（最小 1）にする。
 */
export function decideHeavyWorkers(input: {
  readonly cores: number
  readonly override?: string
  readonly memory: MemoryReading
  readonly heavy: readonly HeavyStageName[]
}): { readonly workers: HeavyWorkers; readonly line: string } {
  const ceiling = Math.max(1, Math.round(input.cores * SHARE_OF_CORES))
  const override = Number(input.override)
  if (Number.isInteger(override) && override > 0) {
    const half = Math.max(1, Math.floor(override / STAGE_COUNT))
    return {
      workers: { test: half, e2e: half },
      line: formatLine(input.heavy, half, half, `TSUKUMO_CHECK_WORKER_BUDGET=${override}`),
    }
  }
  const cpuSource = `CPU ${input.cores} コア`
  if (input.memory.kind === "unread") {
    return {
      workers: { test: ceiling, e2e: ceiling },
      line: formatLine(input.heavy, ceiling, ceiling, `空きを読めない・${cpuSource}`),
    }
  }
  const e2e = decideE2eCount(input.memory, input.heavy.includes("test"), ceiling)
  const sources = { test: cpuSource, "test:e2e": `空き ${input.memory.availablePercent}%` }
  return {
    workers: { test: ceiling, e2e },
    line: `worker ${input.heavy
      .map((name) => `${STAGE_LABEL[name]} ${name === "test" ? ceiling : e2e}（${sources[name]}）`)
      .join("・")}`,
  }
}

function formatLine(
  heavy: readonly HeavyStageName[],
  test: number,
  e2e: number,
  source: string,
): string {
  const counts = heavy
    .map((name) => `${STAGE_LABEL[name]} ${name === "test" ? test : e2e}`)
    .join("・")
  return `worker ${counts}（${source}）`
}

function decideE2eCount(
  memory: Extract<MemoryReading, { kind: "read" }>,
  testRuns: boolean,
  ceiling: number,
): number {
  const spareBytes = ((memory.availablePercent - RESERVED_PERCENT) / 100) * memory.totalBytes
  const e2eBytes = spareBytes - (testRuns ? TEST_STAGE_BYTES : 0)
  return clamp(Math.floor(e2eBytes / E2E_BYTES_PER_WORKER + COUNT_EPSILON), {
    min: 1,
    max: ceiling,
  })
}
