// 推薦役。タスク一覧が届くたびに候補を作り直し、候補の並びが変わったときだけ札を作り直して配る。
// キャッシュに同じ候補があればそれを配り、無ければ背景で問い合わせる。誰もこの問い合わせを待たない。

import type { RecommendationCard } from "../../../shared/recommendation/recommendation-card.ts"
import type { TaskSummaryResult } from "../../../shared/repository/task-summary.ts"
import type { ModelAlias } from "../../../shared/session/run-setting-value.ts"
import type { StructuredQuery } from "../../core/query/structured-query.ts"
import {
  type RecommendationCandidate,
  recommendationCandidates,
  recommendationKey,
} from "./recommendation-candidate.ts"
import {
  parseRecommendationResult,
  RECOMMENDATION_TIMEOUT_MS,
  recommendationQuery,
} from "./recommendation.ts"

/** キャッシュに持つ組の上限（新しい順）。 */
const RECOMMENDATION_CACHE_LIMIT = 8

/** キャッシュの1組。`key` は {@link recommendationKey} の印。 */
export type RecommendationCacheEntry = {
  readonly key: string
  readonly cards: readonly RecommendationCard[]
}

/** 問い合わせが走っている印。持ち主のプロセスと始めた時刻だけを持つ。 */
export type RecommendationRunningMark = {
  readonly key: string
  readonly pid: number
  readonly startedAt: number
}

/** 同じ鍵の問い合わせが別の部屋で走っているあいだ、キャッシュを見に行く間隔（ミリ秒）。 */
const RUNNING_POLL_MS = 500

export type RecommenderPorts = {
  /** 走っている印を読む（無い・読めないときは空）。 */
  readonly readRunning: () => readonly RecommendationRunningMark[]
  /** この鍵の印を自分の持ち物として置く。 */
  readonly markRunning: (key: string, startedAt: number) => void
  /** この鍵の自分の印を外す。 */
  readonly clearRunning: (key: string) => void
  /** プロセスが生きているか。 */
  readonly isAlive: (pid: number) => boolean
  /** 現在時刻（ミリ秒）。 */
  readonly now: () => number
  /** キャッシュの組を新しい順に読む（無い・読めないときは空）。 */
  readonly readCache: () => readonly RecommendationCacheEntry[]
  /** キャッシュを丸ごと書く。失敗しても例外を投げない。 */
  readonly writeCache: (entries: readonly RecommendationCacheEntry[]) => void
  /** 問い合わせを起こすモデル。問い合わせを起こすたびに読む。 */
  readonly readModel: () => ModelAlias
  /** 問い合わせを1回走らせ、`structured_output` をそのまま返す。失敗・中断では reject する。 */
  readonly query: (request: StructuredQuery, signal: AbortSignal) => Promise<unknown>
  /** 札の並びを配る（空は「まだ無い」）。 */
  readonly emit: (cards: readonly RecommendationCard[]) => void
  /**
   * 問い合わせが失敗したことを知らせる関数（中断・時間切れは `recommend-aborted`）。
   * `error` からは `error.name` と code だけを写すこと。
   */
  readonly onFailure: (place: "recommend-aborted" | "recommend-failed", error: unknown) => void
}

export type Recommender = {
  /** タスク一覧が届いたことを知らせる。`unknown` は何もしない（前の札を残す）。 */
  readonly observe: (tasks: TaskSummaryResult) => void
  /** 走っている問い合わせを中断し、以後は何も配らない。 */
  readonly close: () => void
}

/**
 * 候補の並びが前回と違うときだけ動く。
 * キャッシュに当たればその札を配って終わる。
 * 外れたら空の並びを配って古い候補の札を下ろし、走っている問い合わせを中断して新しい候補で1本起こす。
 * 結果が検査を通り、その間に中断・時間切れになっていなければ、キャッシュの先頭へ書いてから配る。
 * 失敗・時間切れ・中断では何も配らない。
 */
export function createRecommender(ports: RecommenderPorts): Recommender {
  let observedKey: string | undefined = undefined
  let running: AbortController | undefined = undefined
  let closed = false
  return {
    observe: (tasks) => {
      if (
        closed ||
        tasks.kind === "unknown" ||
        tasks.kind === "no-beads" ||
        tasks.kind === "loading"
      ) {
        return
      }
      const candidates = recommendationCandidates(tasks)
      const key = recommendationKey(candidates)
      if (key === observedKey) {
        return
      }
      observedKey = key
      running?.abort()
      running = undefined

      const cached = ports.readCache().find((entry) => entry.key === key)
      if (cached !== undefined) {
        ports.emit(cached.cards)
        return
      }
      ports.emit([])
      const controller = new AbortController()
      running = controller
      void start(ports, candidates, key, controller.signal)
    },
    close: () => {
      closed = true
      running?.abort()
    },
  }
}

function hasLiveMark(ports: RecommenderPorts, key: string): boolean {
  const now = ports.now()
  return ports
    .readRunning()
    .some(
      (mark) =>
        mark.key === key &&
        now - mark.startedAt < RECOMMENDATION_TIMEOUT_MS &&
        ports.isAlive(mark.pid),
    )
}

/** 別の部屋が同じ鍵を問い合わせているあいだは待ち、キャッシュに入ればそれを配る。印が消えて鍵が無ければ自分で起こす。 */
async function start(
  ports: RecommenderPorts,
  candidates: readonly RecommendationCandidate[],
  key: string,
  signal: AbortSignal,
): Promise<void> {
  while (hasLiveMark(ports, key)) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, RUNNING_POLL_MS)
    })
    if (signal.aborted) {
      return
    }
    const cached = ports.readCache().find((entry) => entry.key === key)
    if (cached !== undefined) {
      ports.emit(cached.cards)
      return
    }
  }
  await recommend(ports, candidates, key, signal)
}

async function recommend(
  ports: RecommenderPorts,
  candidates: readonly RecommendationCandidate[],
  key: string,
  signal: AbortSignal,
): Promise<void> {
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(RECOMMENDATION_TIMEOUT_MS)])
  ports.markRunning(key, ports.now())
  try {
    const cards = parseRecommendationResult(
      await ports.query(recommendationQuery(candidates, ports.readModel()), bounded),
      candidates,
    )
    if (cards === undefined || bounded.aborted) {
      return
    }
    const others = ports.readCache().filter((entry) => entry.key !== key)
    ports.writeCache([{ key, cards }, ...others].slice(0, RECOMMENDATION_CACHE_LIMIT))
    ports.emit(cards)
  } catch (error) {
    ports.onFailure(bounded.aborted ? "recommend-aborted" : "recommend-failed", error)
  } finally {
    ports.clearRunning(key)
  }
}
