import { describe, expect, it } from "vitest"

import type { StructuredQuery } from "../../../../src/server/core/query/structured-query.ts"
import {
  recommendationCandidates,
  recommendationKey,
} from "../../../../src/server/recommendation/core/recommendation-candidate.ts"
import { createRecommendationFlight } from "../../../../src/server/recommendation/core/recommendation-flight.ts"
import {
  createRecommender,
  type RecommendationCacheEntry,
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

/** セッションのあいだで分けるキャッシュと、走っている問い合わせの束ね。 */
function createWorld(initialCache: readonly RecommendationCacheEntry[] = []) {
  return { cache: initialCache, joinFlight: createRecommendationFlight() }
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
    joinFlight: world.joinFlight,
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

  describe("同じ鍵の問い合わせが2つのセッションから重なったとき", () => {
    function createPair() {
      const world = createWorld()
      const first = createHarness([], world)
      const second = createHarness([], world)
      first.recommender.observe(tasksOf("X-001"))
      second.recommender.observe(tasksOf("X-001"))
      return { world, first, second }
    }

    it("問い合わせは1回だけで、相乗りした側も同じ札を配る", async () => {
      const { first, second } = createPair()

      first.queries[0]?.settle(OUTPUT)
      await flush()

      expect(first.queries).toHaveLength(1)
      expect(second.queries).toHaveLength(0)
      expect(first.emitted).toEqual([[], CARDS])
      expect(second.emitted).toEqual([[], CARDS])
    })

    it("起こした側が閉じても、相乗りした側が待つあいだは中断せず、残った側だけが配る", async () => {
      const { first, second } = createPair()

      first.recommender.close()
      expect(first.queries[0]?.signal.aborted).toBe(false)
      first.queries[0]?.settle(OUTPUT)
      await flush()

      expect(first.emitted).toEqual([[]])
      expect(second.emitted).toEqual([[], CARDS])
    })

    it("待つ側がいなくなったら中断し、次の依頼は新しく起こす", () => {
      const { world, first, second } = createPair()

      first.recommender.close()
      second.recommender.close()
      const third = createHarness([], world)
      third.recommender.observe(tasksOf("X-001"))

      expect(first.queries[0]?.signal.aborted).toBe(true)
      expect(third.queries).toHaveLength(1)
    })

    it("失敗したら両方とも何も配らず、知らせるのは起こした側の1回だけ", async () => {
      const { first, second } = createPair()

      first.queries[0]?.fail()
      await flush()

      expect(first.emitted).toEqual([[]])
      expect(second.emitted).toEqual([[]])
      expect(second.queries).toHaveLength(0)
      expect([...first.failures, ...second.failures]).toEqual(["recommend-failed"])
    })
  })
})
