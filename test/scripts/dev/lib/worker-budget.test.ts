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
    { heavy: ["test", "test:e2e"], percent: 64, workers: 2 },
    { heavy: ["test", "test:e2e"], percent: 61, workers: 1 },
    { heavy: ["test", "test:e2e"], percent: 100, workers: 4 },
    { heavy: ["test", "test:e2e"], percent: 20, workers: 1 },
    { heavy: ["test"], percent: 57, workers: 2 },
    { heavy: ["test"], percent: 100, workers: 4 },
    { heavy: ["test:e2e"], percent: 43, workers: 4 },
  ] as const)(
    "16GB・10 コアで $heavy が走り、空きが $percent% なら単体と E2E に $workers ずつ",
    ({ heavy, percent, workers }) => {
      expect(decideHeavyWorkers({ cores: 10, memory: level(percent), heavy }).workers).toEqual({
        test: workers,
        e2e: workers,
      })
    },
  )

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

  test.each(["0", "abc", ""])(
    "TSUKUMO_CHECK_WORKER_BUDGET の %j は無視して空きで決める",
    (override) => {
      expect(
        decideHeavyWorkers({ cores: 10, override, memory: level(64), heavy: ["test", "test:e2e"] })
          .workers,
      ).toEqual({ test: 2, e2e: 2 })
    },
  )

  test("1行は走る重い段の数と、決めた元を出す", () => {
    expect(
      decideHeavyWorkers({ cores: 10, memory: level(64), heavy: ["test", "test:e2e"] }).line,
    ).toBe("worker 単体 2・E2E 2（空き 64%）")
    expect(
      decideHeavyWorkers({
        cores: 10,
        override: "5",
        memory: level(64),
        heavy: ["test", "test:e2e"],
      }).line,
    ).toBe("worker 単体 2・E2E 2（TSUKUMO_CHECK_WORKER_BUDGET=5）")
    expect(decideHeavyWorkers({ cores: 10, memory: UNREAD, heavy: ["test"] }).line).toBe(
      "worker 単体 4（空きを読めない・CPU 10 コア）",
    )
  })
})
