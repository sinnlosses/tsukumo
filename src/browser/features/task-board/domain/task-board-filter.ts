// 一覧の絞り込み（札と検索）。

import type { TaskSummaryItem } from "../../../../shared/repository/task-summary.ts"
import type { TaskBoardFilter, TaskStateView } from "./task-board-view.ts"

export const FILTER_CHIPS = [
  { filter: "all", label: "すべて" },
  { filter: "doing", label: "進行中" },
  { filter: "ready", label: "着手可" },
  { filter: "blocked", label: "待ち" },
  { filter: "hold", label: "保留" },
  { filter: "draft", label: "ドラフト" },
  { filter: "done", label: "完了" },
] satisfies readonly { readonly filter: TaskBoardFilter; readonly label: string }[]

/** 札の絞り込み。想定外の値はどの札にも属さず、「すべて」でだけ出る。 */
export function matchesFilter(state: TaskStateView, filter: TaskBoardFilter): boolean {
  return filter === "all" || filter === state.kind
}

/** 検索。ID・要約・本文・作業先の部分一致で、語と欄の両方を foldForSearch で畳んで比べる。ID の形は決め打ちしない。 */
export function matchesQuery(task: TaskSummaryItem, query: string): boolean {
  const needle = foldForSearch(query.trim())
  return (
    needle === "" ||
    foldForSearch(task.id).includes(needle) ||
    foldForSearch(task.summary).includes(needle) ||
    foldForSearch(task.body).includes(needle) ||
    (task.workRepo !== undefined && foldForSearch(task.workRepo).includes(needle))
  )
}

/** 探す語と欄の畳み方。NFKC・小文字にし、ハイフン・ダッシュ・マイナス・長音記号を - に寄せる（範囲の 〜 ～ は寄せない）。 */
export function foldForSearch(text: string): string {
  return text.normalize("NFKC").toLowerCase().replaceAll(DASH_LIKE, "-")
}

const DASH_LIKE = /[‐-―−ー]/gu
