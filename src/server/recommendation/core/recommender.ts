// 推薦役。タスク一覧が届くたびに候補を作り直し、候補の並びが変わったときだけ札を作り直して配る。
// キャッシュに同じ候補があればそれを配り、無ければバックグラウンドで問い合わせる。誰もこの問い合わせを待たない。

import type { RecommendationCard } from "../../../shared/recommendation/recommendation-card.ts"
import type { TaskSummaryResult } from "../../../shared/repository/task-summary.ts"
import type { ModelAlias } from "../../../shared/session/run-setting-value.ts"
import type { StructuredQuery } from "../../core/query/structured-query.ts"
import {
  type RecommendationCandidate,
  recommendationCandidates,
  recommendationKey,
} from "./recommendation-candidate.ts"
import type { RecommendationFlight } from "./recommendation-flight.ts"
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

export type RecommenderPorts = {
  /** 同じ鍵の問い合わせを、走っていれば相乗りし、無ければ起こす。全セッションで1つを分ける。 */
  readonly joinFlight: RecommendationFlight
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
 * 外れたら空の並びを配って古い候補の札を下ろし、前の問い合わせを手放して新しい候補で問い合わせる。
 * 同じ鍵の問い合わせがほかのセッションで走っていれば相乗りし、待つセッションが無くなった問い合わせは中断する。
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
      void deliver(ports, candidates, key, controller.signal)
    },
    close: () => {
      closed = true
      running?.abort()
    },
  }
}

/** 問い合わせ（か相乗り）の結果を待ち、待つあいだに中断されていなければ配る。 */
async function deliver(
  ports: RecommenderPorts,
  candidates: readonly RecommendationCandidate[],
  key: string,
  signal: AbortSignal,
): Promise<void> {
  const cards = await ports.joinFlight(key, signal, (shared) =>
    recommend(ports, candidates, key, shared),
  )
  if (cards !== undefined && !signal.aborted) {
    ports.emit(cards)
  }
}

/** 1回問い合わせ、得た札をキャッシュの先頭へ書いて返す。得られなければ undefined。 */
async function recommend(
  ports: RecommenderPorts,
  candidates: readonly RecommendationCandidate[],
  key: string,
  signal: AbortSignal,
): Promise<readonly RecommendationCard[] | undefined> {
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(RECOMMENDATION_TIMEOUT_MS)])
  try {
    const cards = parseRecommendationResult(
      await ports.query(recommendationQuery(candidates, ports.readModel()), bounded),
      candidates,
    )
    if (cards === undefined || bounded.aborted) {
      return undefined
    }
    const others = ports.readCache().filter((entry) => entry.key !== key)
    ports.writeCache([{ key, cards }, ...others].slice(0, RECOMMENDATION_CACHE_LIMIT))
    return cards
  } catch (error) {
    ports.onFailure(bounded.aborted ? "recommend-aborted" : "recommend-failed", error)
    return undefined
  }
}
