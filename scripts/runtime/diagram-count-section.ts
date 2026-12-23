// 強調の数・`graph` のラベルの無いエッジの割合・`graph` のノード数の分布 × レポート数。

import type { UsageRecord } from "./report-usage-row.ts"

export function countSection(rows: readonly UsageRecord[]): string {
  if (rows.length === 0) {
    return "強調の数・ラベルの無いエッジの割合・ノード数の分布: 記録した行が無い"
  }
  const emphasisBuckets = ["0", "1", "2", "3以上"]
  const unlabeledBuckets = ["0%", "1〜49%", "50%以上"]
  const nodeBuckets = ["〜5", "6〜10", "11以上"]
  const scopes = [
    ["全レポート", rows],
    ["task の最終レポート", rows.filter((record) => record.forTask)],
  ] as const
  return scopes
    .flatMap(([scope, scoped]) => [
      bucketTable(
        `強調の数の分布 × レポート数（${scope}。${String(scoped.length)}件のうち。外す基準の対象ではない）`,
        emphasisBuckets,
        scoped,
        emphasisBucket,
      ),
      bucketTable(
        `graph のあるレポートのラベルの無いエッジの割合（${scope}。graph のあるものだけが分母。外す基準の対象ではない）`,
        unlabeledBuckets,
        scoped,
        unlabeledBucket,
        hasGraph,
      ),
      bucketTable(
        `graph のノード数の分布（${scope}。graph のあるものだけが分母。外す基準の対象ではない）`,
        nodeBuckets,
        scoped,
        nodeBucket,
        hasGraph,
      ),
    ])
    .join("\n\n")
}

function bucketTable(
  title: string,
  buckets: readonly string[],
  source: readonly UsageRecord[],
  bucketOf: (record: UsageRecord) => string,
  applies: (record: UsageRecord) => boolean = () => true,
): string {
  const target = source.filter(applies)
  const bucketLines = buckets.map((bucket) => {
    const count = target.filter((record) => bucketOf(record) === bucket).length
    const percent = (target.length === 0 ? 0 : (count / target.length) * 100).toFixed(1)
    return `  ${bucket.padEnd(10)} ${String(count).padStart(5)}  ${percent.padStart(5)}%`
  })
  return [`${title}:`, ...bucketLines].join("\n")
}

function emphasisBucket(record: UsageRecord): string {
  return record.emphasisCount >= 3 ? "3以上" : String(record.emphasisCount)
}

function unlabeledBucket(record: UsageRecord): string {
  const percent = (record.graphUnlabeledEdgeCount / record.graphEdgeCount) * 100
  if (record.graphEdgeCount === 0 || percent === 0) {
    return "0%"
  }
  return percent < 50 ? "1〜49%" : "50%以上"
}

function hasGraph(record: UsageRecord): boolean {
  return record.graphNodeCount > 0
}

function nodeBucket(record: UsageRecord): string {
  return record.graphNodeCount <= 5 ? "〜5" : record.graphNodeCount <= 10 ? "6〜10" : "11以上"
}
