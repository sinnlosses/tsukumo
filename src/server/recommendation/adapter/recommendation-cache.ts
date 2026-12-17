// おすすめのカードのキャッシュ。ファイルに触るのはここだけで、保存先は `~/.tsukumo/recommendation.json`。
// 入るのは候補の並びの印（タスク一覧から作ったもの）と札（候補のキーと理由の1行）の組だけで、会話は入らない。

import process from "node:process"

import { z } from "zod"

import type { RecommendationCard } from "../../../shared/recommendation/recommendation-card.ts"
import { versionedJsonFile } from "../../adapter/lib/json-file.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"
import type { RecommendationCacheEntry, RecommendationRunningMark } from "../core/recommender.ts"

/** ファイルの形の版。形を変えたら上げ、古いファイルと見分ける。 */
const RECOMMENDATION_CACHE_FORMAT_VERSION = 1 satisfies number

const recommendationCardSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("resume"), reason: z.string() }),
  z.object({ kind: z.literal("task"), taskId: z.string(), reason: z.string() }),
]) satisfies z.ZodType<RecommendationCard>

const recommendationCacheSchema = z.object({
  entries: z.array(z.object({ key: z.string(), cards: z.array(recommendationCardSchema) })),
})

/** 組を新しい順に読む。ファイルが無い・壊れている・版や形が違うときは空。 */
export function readRecommendationCache(
  path: string = recommendationCachePath(),
): readonly RecommendationCacheEntry[] {
  return recommendationCacheFile(path).read()?.entries ?? []
}

/** 組を丸ごと書く。失敗しても例外を投げない。 */
export function writeRecommendationCache(
  entries: readonly RecommendationCacheEntry[],
  path: string = recommendationCachePath(),
): void {
  recommendationCacheFile(path).write({ entries })
}

const recommendationRunningSchema = z.object({
  marks: z.array(z.object({ key: z.string(), pid: z.number(), startedAt: z.number() })),
})

/** 問い合わせが走っている印を読む。ファイルが無い・壊れているときは空。 */
export function readRecommendationRunning(
  path: string = recommendationRunningPath(),
): readonly RecommendationRunningMark[] {
  return recommendationRunningFile(path).read()?.marks ?? []
}

/** 自分の印を鍵ごとに置く（同じ鍵の印は置き換える）。失敗しても例外を投げない。 */
export function markRecommendationRunning(
  key: string,
  startedAt: number,
  path: string = recommendationRunningPath(),
): void {
  const others = readRecommendationRunning(path).filter((mark) => mark.key !== key)
  recommendationRunningFile(path).write({
    marks: [...others, { key, pid: process.pid, startedAt }],
  })
}

/** 自分の印だけを外す。 */
export function clearRecommendationRunning(
  key: string,
  path: string = recommendationRunningPath(),
): void {
  const marks = readRecommendationRunning(path)
  const rest = marks.filter((mark) => !(mark.key === key && mark.pid === process.pid))
  if (rest.length !== marks.length) {
    recommendationRunningFile(path).write({ marks: rest })
  }
}

/** プロセスが生きているか。権限が無くて信号を送れないときも生きているとみなす。 */
export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EPERM"
  }
}

function recommendationRunningFile(path: string) {
  return versionedJsonFile({
    version: RECOMMENDATION_CACHE_FORMAT_VERSION,
    schema: recommendationRunningSchema,
    path,
  })
}

function recommendationRunningPath(): string {
  return tsukumoHomePath("recommendationRunning")
}

function recommendationCacheFile(path: string) {
  return versionedJsonFile({
    version: RECOMMENDATION_CACHE_FORMAT_VERSION,
    schema: recommendationCacheSchema,
    path,
  })
}

function recommendationCachePath(): string {
  return tsukumoHomePath("recommendationCache")
}
