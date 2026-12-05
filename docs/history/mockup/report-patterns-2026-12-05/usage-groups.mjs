// report-usage（レポートの構造だけの記録。本文は入っていない）を、置かれたコンポーネントの組み合わせで群に分けて数える。
// compare.html の「使用記録が示す現状」の数の出どころ。種類ごとの必須の材料の欠けは scripts/runtime/report-block-usage.ts が数える。
// 使い方: node docs/history/mockup/report-patterns-2026-12-05/usage-groups.mjs [開始日 YYYY-MM-DD]

import { readFileSync, readdirSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import process from "node:process"

const DIR = path.join(process.env.TSUKUMO_HOME ?? path.join(os.homedir(), ".tsukumo"), "report-usage")
const SINCE = process.argv[2] ?? "2026-11-08"

const rows = []
for (const name of readdirSync(DIR).toSorted()) {
  if (!name.endsWith(".jsonl") || name.slice(0, 10) < SINCE) continue
  for (const line of readFileSync(path.join(DIR, name), "utf8").split("\n")) {
    if (line.trim() === "") continue
    try {
      rows.push(JSON.parse(line))
    } catch {
      // 壊れた行は数えない。
    }
  }
}
const accepted = rows.filter((row) => row.kind === undefined && row.driver !== "fake" && row.reportSchema === "a2ui")
const rejected = rows.filter((row) => row.kind === "rejected")

const percent = (count, total) => (total === 0 ? "-" : `${((count / total) * 100).toFixed(1)}%`)
const median = (values) => {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted.length === 0 ? 0 : sorted[Math.floor(sorted.length / 2)]
}
const has = (row, name) => (row.componentNames ?? []).includes(name)

/** 置かれたコンポーネントと欄から導く群。上から順に当て、最初に当たった群に入れる。 */
function groupOf(row) {
  const image = has(row, "Picture") || row.figureKind === "image"
  if (row.taskOutcome === "stopped") return "止めた"
  if (row.figureKind === "none" && row.noneReason === "short-answer") return "短い答え"
  if (has(row, "Options") || has(row, "Matrix")) return "案の比較・採否"
  if (has(row, "Trace")) return "試行の記録"
  if (row.figureKind === "compare" && image) return "画面の前後"
  if (image) return "画面の画像"
  if (row.figureKind === "chart" || has(row, "Chart") || has(row, "Stats") || row.hasKeyFigures === true) return "数の報告"
  if (row.figureKind === "compare") return "前後・対の説明"
  if (row.figureKind === "graph") return "構造・流れの説明"
  if (has(row, "Claims")) return "確度つきの所見"
  return "文と表だけ"
}

// 受け付けの直前（同じセッションの前の受け付けより後）にあった差し戻しの数を、レポートごとに数える。
const bySession = Map.groupBy(accepted, (row) => row.sessionId)
const rejectedAt = Map.groupBy(rejected, (row) => row.sessionId)
const groups = new Map()
let reportsWithRejection = 0
for (const [sessionId, reports] of bySession) {
  const times = (rejectedAt.get(sessionId) ?? []).map((row) => row.at)
  let last = ""
  for (const report of reports.toSorted((a, b) => a.at.localeCompare(b.at))) {
    const count = times.filter((at) => at > last && at <= report.at).length
    last = report.at
    if (count > 0) reportsWithRejection += 1
    const name = groupOf(report)
    const group = groups.get(name) ?? { reports: [], withRejection: 0, rejections: 0 }
    group.reports.push(report)
    group.withRejection += count > 0 ? 1 : 0
    group.rejections += count
    groups.set(name, group)
  }
}

const withTask = accepted.filter((row) => row.forTask === true)
const withoutTask = accepted.filter((row) => row.forTask !== true)
console.log(`期間 ${SINCE} 以降: 受け付け ${accepted.length} 件・差し戻し ${rejected.length} 件`)
console.log(`task あり ${withTask.length} 件（${percent(withTask.length, accepted.length)}）・task なし ${withoutTask.length} 件（${percent(withoutTask.length, accepted.length)}）`)
console.log(`差し戻しを 1 回以上受けてから通ったレポート ${reportsWithRejection} 件（${percent(reportsWithRejection, accepted.length)}）`)

console.log("\n報告の種類（task のあるレポート）:")
const genres = Map.groupBy(withTask, (row) => row.taskGenre ?? "unspecified")
for (const [genre, reports] of [...genres].toSorted((a, b) => b[1].length - a[1].length)) {
  console.log(`  ${genre.padEnd(12)} ${String(reports.length).padStart(4)}  ${percent(reports.length, withTask.length)}`)
}

console.log("\n構造から導いた群: 件数・全体比・task あり/なし・字数の中央値・差し戻しを受けた割合・1 件あたりの差し戻し")
for (const [name, group] of [...groups].toSorted((a, b) => b[1].reports.length - a[1].reports.length)) {
  const total = group.reports.length
  const tasked = group.reports.filter((row) => row.forTask === true).length
  console.log(
    `  ${name}\t${total}\t${percent(total, accepted.length)}\t${tasked}/${total - tasked}\t${median(group.reports.map((row) => row.argumentChars?.total ?? 0))}\t${percent(group.withRejection, total)}\t${(group.rejections / total).toFixed(2)}`,
  )
}
