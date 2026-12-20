import { describe, expect, test } from "vitest"

import {
  decideHeavyWorkers,
  type MemoryReading,
  parseMemoryReading,
} from "../../../../scripts/dev/lib/worker-budget.ts"

const SIXTEEN_GIB = 16 * 1024 ** 3

function level(availablePercent: number): MemoryReading {
  return { kind: "read", availablePercent, totalBytes: SIXTEEN_GIB }
}

const UNREAD = { kind: "unread" } as const satisfies MemoryReading

describe("parseMemoryReading", () => {
  test("末尾の改行つきの整数を空きの割合として読む", () => {
    expect(parseMemoryReading("64\n", SIXTEEN_GIB)).toEqual(level(64))
  })

  test.each(["", "abc", "101", "-1", "6.4", "0x10"])("%j は読めない", (output) => {
    expect(parseMemoryReading(output, SIXTEEN_GIB)).toEqual(UNREAD)
  })
})

describe("decideHeavyWorkers", () => {
  test.each([
    { percent: 47, e2e: 1 },
    { percent: 48, e2e: 2 },
    { percent: 50, e2e: 2 },
    { percent: 51, e2e: 3 },
    { percent: 52, e2e: 3 },
    { percent: 53, e2e: 4 },
    { percent: 100, e2e: 4 },
    { percent: 20, e2e: 1 },
  ])(
    "16GB・10 コアで単体と E2E が走り、空きが $percent% なら単体は 4、E2E は $e2e",
    ({ percent, e2e }) => {
      expect(
        decideHeavyWorkers({ cores: 10, memory: level(percent), heavy: ["test", "test:e2e"] })
          .workers,
      ).toEqual({ test: 4, e2e })
    },
  )

  test.each([
    { percent: 37, e2e: 1 },
    { percent: 38, e2e: 2 },
    { percent: 41, e2e: 3 },
    { percent: 43, e2e: 4 },
  ])("16GB・10 コアで E2E だけが走り、空きが $percent% なら E2E は $e2e", ({ percent, e2e }) => {
    expect(
      decideHeavyWorkers({ cores: 10, memory: level(percent), heavy: ["test:e2e"] }).workers.e2e,
    ).toBe(e2e)
  })

  test.each([20, 100])("単体だけが走るなら、空きが %i% でも単体は 4", (percent) => {
    expect(
      decideHeavyWorkers({ cores: 10, memory: level(percent), heavy: ["test"] }).workers.test,
    ).toBe(4)
  })

  test.each([
    { cores: 1, workers: 1 },
    { cores: 4, workers: 2 },
    { cores: 8, workers: 3 },
    { cores: 10, workers: 4 },
    { cores: 12, workers: 5 },
    { cores: 20, workers: 8 },
  ])("空きを読めなければ $cores コアで $workers ずつ", ({ cores, workers }) => {
    expect(
      decideHeavyWorkers({ cores, memory: UNREAD, heavy: ["test", "test:e2e"] }).workers,
    ).toEqual({ test: workers, e2e: workers })
  })

  test("TSUKUMO_CHECK_WORKER_BUDGET が正の整数なら空きによらず半分ずつ（最小 1）", () => {
    const heavy = ["test", "test:e2e"] as const
    expect(
      decideHeavyWorkers({ cores: 10, override: "5", memory: level(20), heavy }).workers,
    ).toEqual({ test: 2, e2e: 2 })
    expect(
      decideHeavyWorkers({ cores: 10, override: "5", memory: level(100), heavy }).workers,
    ).toEqual({ test: 2, e2e: 2 })
    expect(
      decideHeavyWorkers({ cores: 10, override: "1", memory: level(100), heavy }).workers,
    ).toEqual({ test: 1, e2e: 1 })
  })

  test.each(["0", "abc", ""])("TSUKUMO_CHECK_WORKER_BUDGET の %j は無視して決める", (override) => {
    expect(
      decideHeavyWorkers({ cores: 10, override, memory: level(52), heavy: ["test", "test:e2e"] })
        .workers,
    ).toEqual({ test: 4, e2e: 3 })
  })

  test("1行は走る重い段の数と、段ごとに決めた元を出す", () => {
    expect(
      decideHeavyWorkers({ cores: 10, memory: level(52), heavy: ["test", "test:e2e"] }).line,
    ).toBe("worker 単体 4（CPU 10 コア）・E2E 3（空き 52%）")
    expect(decideHeavyWorkers({ cores: 10, memory: level(52), heavy: ["test"] }).line).toBe(
      "worker 単体 4（CPU 10 コア）",
    )
    expect(decideHeavyWorkers({ cores: 10, memory: level(52), heavy: ["test:e2e"] }).line).toBe(
      "worker E2E 4（空き 52%）",
    )
    expect(
      decideHeavyWorkers({
        cores: 10,
        override: "5",
        memory: level(64),
        heavy: ["test", "test:e2e"],
      }).line,
    ).toBe("worker 単体 2・E2E 2（TSUKUMO_CHECK_WORKER_BUDGET=5）")
    expect(
      decideHeavyWorkers({ cores: 10, memory: UNREAD, heavy: ["test", "test:e2e"] }).line,
    ).toBe("worker 単体 4・E2E 4（空きを読めない・CPU 10 コア）")
  })
})
