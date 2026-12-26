import { afterEach, describe, expect, it, vi } from "vitest"

import type { StructuredQuery } from "../../../../src/server/core/query/structured-query.ts"
import {
  recommendationCandidates,
  recommendationKey,
} from "../../../../src/server/recommendation/core/recommendation-candidate.ts"
import { RECOMMENDATION_TIMEOUT_MS } from "../../../../src/server/recommendation/core/recommendation.ts"
import {
  createRecommender,
  type RecommendationCacheEntry,
  type RecommendationRunningMark,
} from "../../../../src/server/recommendation/core/recommender.ts"
import type { RecommendationCard } from "../../../../src/shared/recommendation/recommendation-card.ts"
import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../src/shared/repository/task-summary.ts"
import { knownTaskSummary, taskStatusOfWord } from "../../../fixture/session-state.ts"

// `query()` は差し替え、本物の claude は起こさない。タスク一覧はすべて架空。

function tasksOf(
  ...ids: readonly string[]
): Extract<TaskSummaryResult, { readonly kind: "known" }> {
  return knownTaskSummary(
    ids.map((id): TaskSummaryItem => ({
      id,
      summary: `架空の${id}`,
      status: taskStatusOfWord("todo"),
      dependencies: [],
      waitingFor: [],
      labels: [],
      difficulty: undefined,
      loopable: undefined,
      importance: "normal",
      urgency: "normal",
      body: "",
      location: { kind: "none" },
      createdAtEpochMilliseconds: 0,
    })),
  )
}

const OUTPUT = { cards: [{ key: "X-001", reason: "架空の理由" }] }
const CARDS: readonly RecommendationCard[] = [
  { kind: "task", taskId: "X-001", reason: "架空の理由" },
]

/** 部屋のあいだで共有するファイル（キャッシュと走っている印）と、プロセスの生死・時計。 */
function createWorld(initialCache: readonly RecommendationCacheEntry[] = []) {
  const marks: readonly RecommendationRunningMark[] = []
  return {
    cache: initialCache,
    marks,
    alive: new Set<number>([1]),
    nowMs: 1_000_000,
  }
}

/** 呼ばれた問い合わせ・配った札・書いたキャッシュを覚える口。問い合わせの結果は外から解く。 */
function createHarness(
  initialCache: readonly RecommendationCacheEntry[] = [],
  world = createWorld(initialCache),
) {
  const emitted: (readonly RecommendationCard[])[] = []
  const failures: string[] = []
  const queries: {
    readonly request: StructuredQuery
    readonly signal: AbortSignal
    readonly settle: (value: unknown) => void
    readonly fail: () => void
  }[] = []
  const recommender = createRecommender({
    readModel: () => "sonnet",
    readCache: () => world.cache,
    writeCache: (entries) => {
      world.cache = entries
    },
    readRunning: () => world.marks,
    markRunning: (key, startedAt) => {
      world.marks = [...world.marks.filter((mark) => mark.key !== key), { key, pid: 1, startedAt }]
    },
    clearRunning: (key) => {
      world.marks = world.marks.filter((mark) => mark.key !== key)
    },
    isAlive: (pid) => world.alive.has(pid),
    now: () => world.nowMs,
    query: (request, signal) =>
      new Promise((resolve, reject) => {
        queries.push({ request, signal, settle: resolve, fail: () => reject(new Error("架空")) })
      }),
    emit: (cards) => {
      emitted.push(cards)
    },
    onFailure: (place) => {
      failures.push(place)
    },
  })
  return { recommender, emitted, queries, failures, cache: () => world.cache }
}

/** 解いた問い合わせの続き（検査・書き込み・配る）が走り終わるのを待つ。 */
function flush(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

describe("createRecommender", () => {
  it("キャッシュに無ければ空を配ってから問い合わせ、結果をキャッシュの先頭へ書いて配る", async () => {
    const older = { key: "架空の古い印", cards: [] }
    const harness = createHarness([older])

    harness.recommender.observe(tasksOf("X-001"))
    harness.queries[0]?.settle(OUTPUT)
    await flush()

    expect(harness.emitted).toEqual([[], CARDS])
    expect(harness.queries[0]?.request.model).toBe("sonnet")
    expect(harness.cache()).toEqual([
      { key: recommendationKey(recommendationCandidates(tasksOf("X-001"))), cards: CARDS },
      older,
    ])
  })

  it("候補が同じなら問い合わせず、キャッシュに当たれば問い合わせずにその札を配る", () => {
    const key = recommendationKey(recommendationCandidates(tasksOf("X-001")))
    const harness = createHarness([{ key, cards: CARDS }])

    harness.recommender.observe(tasksOf("X-001"))
    harness.recommender.observe(tasksOf("X-001"))

    expect(harness.queries).toHaveLength(0)
    expect(harness.emitted).toEqual([CARDS])
  })

  it("失敗では空のほかに何も配らず、キャッシュも書かない", async () => {
    const harness = createHarness()

    harness.recommender.observe(tasksOf("X-001"))
    harness.queries[0]?.fail()
    await flush()

    expect(harness.emitted).toEqual([[]])
    expect(harness.cache()).toEqual([])
    expect(harness.failures).toEqual(["recommend-failed"])
  })

  it("中断されたあとの失敗は recommend-aborted として知らせる", async () => {
    const harness = createHarness()

    harness.recommender.observe(tasksOf("X-001"))
    harness.recommender.close()
    harness.queries[0]?.fail()
    await flush()

    expect(harness.emitted).toEqual([[]])
    expect(harness.failures).toEqual(["recommend-aborted"])
  })

  it("候補が変わったら走っている問い合わせを中断し、遅れて届いた古い結果は配らない", async () => {
    const harness = createHarness()

    harness.recommender.observe(tasksOf("X-001"))
    harness.recommender.observe(tasksOf("X-001", "X-002"))
    harness.queries[0]?.settle(OUTPUT)
    await flush()

    expect(harness.queries[0]?.signal.aborted).toBe(true)
    expect(harness.queries).toHaveLength(2)
    expect(harness.emitted).toEqual([[], []])
  })

  it.each<TaskSummaryResult>([{ kind: "unknown" }, { kind: "no-beads" }])(
    "一覧が $kind のときは何もしない",
    (result) => {
      const harness = createHarness()

      harness.recommender.observe(result)

      expect(harness.queries).toHaveLength(0)
      expect(harness.emitted).toEqual([])
    },
  )

  describe("同じ鍵を別の部屋が問い合わせているとき", () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    it("問い合わせは1回だけで、待った側も同じ札を配る", async () => {
      vi.useFakeTimers()
      const world = createWorld()
      const first = createHarness([], world)
      const second = createHarness([], world)

      first.recommender.observe(tasksOf("X-001"))
      second.recommender.observe(tasksOf("X-001"))
      first.queries[0]?.settle(OUTPUT)
      await vi.advanceTimersByTimeAsync(1000)

      expect(first.queries).toHaveLength(1)
      expect(second.queries).toHaveLength(0)
      expect(first.emitted).toEqual([[], CARDS])
      expect(second.emitted).toEqual([[], CARDS])
    })

    it("先に起こした側が失敗してキャッシュに鍵が無ければ、待った側が自分で1本起こす", async () => {
      vi.useFakeTimers()
      const world = createWorld()
      const first = createHarness([], world)
      const second = createHarness([], world)

      first.recommender.observe(tasksOf("X-001"))
      second.recommender.observe(tasksOf("X-001"))
      first.queries[0]?.fail()
      await vi.advanceTimersByTimeAsync(1000)
      second.queries[0]?.settle(OUTPUT)
      await vi.advanceTimersByTimeAsync(0)

      expect(second.queries).toHaveLength(1)
      expect(second.emitted).toEqual([[], CARDS])
    })

    it.each([
      [
        "持ち主のプロセスがいない印",
        (world: ReturnType<typeof createWorld>) => world.alive.clear(),
      ],
      [
        "時間切れを過ぎた印",
        (world: ReturnType<typeof createWorld>) => {
          world.nowMs += RECOMMENDATION_TIMEOUT_MS
        },
      ],
    ])("%sは待たずに起こす", (_name, expire) => {
      const world = createWorld()
      const key = recommendationKey(recommendationCandidates(tasksOf("X-001")))
      world.marks = [{ key, pid: 1, startedAt: world.nowMs }]
      expire(world)
      const harness = createHarness([], world)

      harness.recommender.observe(tasksOf("X-001"))

      expect(harness.queries).toHaveLength(1)
    })
  })
})
