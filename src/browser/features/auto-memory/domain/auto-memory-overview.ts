// 記憶の概要。記憶の写しと探す語から、記憶のタブに出す形を導く。

import { countBy, filter, pipe, sortBy, take, unique } from "remeda"

import {
  AUTO_MEMORY_TYPE_VALUES,
  type AutoMemoryEntry,
  type AutoMemoryReport,
  type AutoMemoryType,
} from "../../../../shared/auto-memory/auto-memory.ts"
import { zonedDateTime } from "../../../utils/clock.ts"
import { foldForSearch } from "../../../utils/search-fold.ts"
import { AUTO_MEMORY_UNINDEXED_HEAD_DOM_ID, autoMemoryRowDomId } from "./auto-memory-row-dom-id.ts"

/** 写しがまだ届いていない。 */
export type AutoMemoryPending = { readonly kind: "pending" }

export type AutoMemoryTypeCount = { readonly label: string; readonly count: number }

export type AutoMemoryOverview =
  /** 届く前と unavailable。骨組みを出す */
  | { readonly kind: "pending" }
  | { readonly kind: "not-loaded" }
  | { readonly kind: "empty" }
  | {
      readonly kind: "browse"
      readonly count: number
      /** 索引の中から、更新の新しい順に3件。同時刻は fileName の順 */
      readonly recent: readonly AutoMemoryEntry[]
      /** 全件。known の語は AUTO_MEMORY_TYPE_VALUES の順、other は初出の順、none は最後。0件の種類は出さない */
      readonly types: readonly AutoMemoryTypeCount[]
      /** 索引の外の全件。写しの順のまま */
      readonly unindexed: readonly AutoMemoryEntry[]
    }
  | {
      readonly kind: "search"
      readonly count: number
      readonly query: string
      /** 題・説明・fileName の部分一致（大小を区別しない）。写しの順 */
      readonly matches: readonly AutoMemoryEntry[]
    }

const RECENT_COUNT = 3

const NONE_TYPE_LABEL = "種類なし"

export function autoMemoryOverviewOf(
  report: AutoMemoryReport | AutoMemoryPending,
  query: string,
): AutoMemoryOverview {
  switch (report.kind) {
    case "pending":
    case "unavailable":
      return { kind: "pending" }
    case "not-loaded":
      return { kind: "not-loaded" }
    case "ready":
      return readyOverviewOf(report.entries, query.trim())
  }
}

/** 止まり場所の群の口。行なら `fileName` を持つ。 */
export type AutoMemoryTabStop = { readonly domId: string; readonly fileName?: string }

/**
 * 止まり場所の群に入る口（行と索引に無いファイルの畳みの口）を画面の上からの順に。
 * 行だけを抜いた並びが、前後の移り先と探す欄の ↑↓ の並び。`recent` と `unindexed` は交わらない。
 */
export function autoMemoryTabStopsOf(
  overview: AutoMemoryOverview,
  unindexedOpen: boolean,
): readonly AutoMemoryTabStop[] {
  switch (overview.kind) {
    case "browse":
      return [
        ...overview.recent.map(rowStopOf),
        ...(overview.unindexed.length === 0 ? [] : [{ domId: AUTO_MEMORY_UNINDEXED_HEAD_DOM_ID }]),
        ...(unindexedOpen ? overview.unindexed.map(rowStopOf) : []),
      ]
    case "search":
      return overview.matches.map(rowStopOf)
    case "pending":
    case "not-loaded":
    case "empty":
      return []
  }
}

/** 種類の語。known は語そのもの、other は書かれた字、none は「種類なし」。 */
export function autoMemoryTypeLabel(type: AutoMemoryType): string {
  switch (type.kind) {
    case "known":
      return type.value
    case "other":
      return type.raw
    case "none":
      return NONE_TYPE_LABEL
  }
}

/** 更新日（`YYYY-MM-DD`）。タイムゾーンは呼ぶ側が読む。 */
export function autoMemoryUpdatedOn(entry: AutoMemoryEntry, timeZone: string): string {
  return zonedDateTime(entry.updatedAtEpochMilliseconds, timeZone).toPlainDate().toString()
}

/** 題・説明・fileName の部分一致で、語と欄の両方を foldForSearch で畳んで比べる。前後の空白を落として空なら、どれにも当たる。 */
export function matchesAutoMemoryQuery(entry: AutoMemoryEntry, query: string): boolean {
  const needle = foldForSearch(query.trim())
  return [entry.title, entry.description ?? "", entry.fileName].some((text) =>
    foldForSearch(text).includes(needle),
  )
}

/** 全件の種類ごとの件数。known の語は AUTO_MEMORY_TYPE_VALUES の順、other は初出の順、none は最後。0件の種類は出さない。 */
export function typeCountsOf(entries: readonly AutoMemoryEntry[]): readonly AutoMemoryTypeCount[] {
  const counts = countBy(entries, (entry) => autoMemoryTypeLabel(entry.type))
  const others = unique(
    entries.flatMap((entry) => (entry.type.kind === "other" ? [entry.type.raw] : [])),
  )
  return [...AUTO_MEMORY_TYPE_VALUES, ...others, NONE_TYPE_LABEL].flatMap((label) => {
    const count = counts[label]
    return count === undefined ? [] : [{ label, count }]
  })
}

function rowStopOf(entry: AutoMemoryEntry): AutoMemoryTabStop {
  return { domId: autoMemoryRowDomId(entry.fileName), fileName: entry.fileName }
}

function readyOverviewOf(entries: readonly AutoMemoryEntry[], query: string): AutoMemoryOverview {
  if (entries.length === 0) {
    return { kind: "empty" }
  }
  if (query !== "") {
    return {
      kind: "search",
      count: entries.length,
      query,
      matches: entries.filter((entry) => matchesAutoMemoryQuery(entry, query)),
    }
  }
  return {
    kind: "browse",
    count: entries.length,
    recent: pipe(
      entries,
      filter((entry) => entry.indexed),
      sortBy([(entry) => entry.updatedAtEpochMilliseconds, "desc"], (entry) => entry.fileName),
      take(RECENT_COUNT),
    ),
    types: typeCountsOf(entries),
    unindexed: entries.filter((entry) => !entry.indexed),
  }
}
