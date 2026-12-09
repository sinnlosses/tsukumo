// 記憶の一覧モード。記憶の写しと検索の語・絞り込み・選んでいる行から、絞り込みの札・表の区切り・選んだ記憶を導く。

import type {
  AutoMemoryEntry,
  AutoMemoryReport,
} from "../../../../shared/auto-memory/auto-memory.ts"
import { isChosen, isPinned, type BoardChosen } from "../../../domain/board-selection.ts"
import {
  autoMemoryTypeLabel,
  matchesAutoMemoryQuery,
  typeCountsOf,
  type AutoMemoryPending,
} from "./auto-memory-overview.ts"
import { autoMemoryOptionDomId } from "./auto-memory-row-dom-id.ts"

const GROUP_KINDS = [
  "indexed",
  "unindexed",
] as const satisfies readonly AutoMemoryBoardGroup["kind"][]

/** 種類は `autoMemoryTypeLabel` の字。「索引に無い」は `indexed` が false の記憶。 */
export type AutoMemoryBoardFilter = "all" | "unindexed" | `type:${string}`

/** 件数は探す・絞る前の全体。 */
export type AutoMemoryBoardChip = {
  readonly filter: AutoMemoryBoardFilter
  readonly label: string
  readonly count: number
}

export type AutoMemoryBoardRow = {
  readonly entry: AutoMemoryEntry
  readonly optionId: string
  readonly selected: boolean
  /** 探す・絞るには当たらないが、名指して開いた・飛んだ先として出している行。 */
  readonly outOfFilter: boolean
}

/** 写しの順のまま、索引にある記憶と索引に無いファイルに分ける。0件の区切りは出さない。 */
export type AutoMemoryBoardGroup = {
  readonly kind: "indexed" | "unindexed"
  readonly rows: readonly AutoMemoryBoardRow[]
}

export type AutoMemoryBoardView =
  /** 届く前と unavailable。骨組みを出す */
  | { readonly kind: "pending" }
  | { readonly kind: "not-loaded" }
  | { readonly kind: "empty" }
  | {
      readonly kind: "known"
      readonly total: number
      /** 札に無い絞り込み（写しから消えた種類）は `all` に落としたもの。 */
      readonly filter: AutoMemoryBoardFilter
      /** すべて・種類（`typeCountsOf` の順）・索引に無い（1件以上のときだけ）。 */
      readonly chips: readonly AutoMemoryBoardChip[]
      readonly groups: readonly AutoMemoryBoardGroup[]
      /** ↑↓ の順。`groups` を順に平らにしたもの。 */
      readonly rows: readonly AutoMemoryBoardRow[]
      /** 選んでいる行。行が0件なら無い。 */
      readonly selected?: AutoMemoryEntry
    }

export function autoMemoryBoardOf(
  report: AutoMemoryReport | AutoMemoryPending,
  state: {
    readonly query: string
    readonly filter: AutoMemoryBoardFilter
    readonly chosen: BoardChosen
  },
): AutoMemoryBoardView {
  switch (report.kind) {
    case "pending":
    case "unavailable":
      return { kind: "pending" }
    case "not-loaded":
      return { kind: "not-loaded" }
    case "ready":
      return report.entries.length === 0
        ? { kind: "empty" }
        : knownBoardOf(report.entries, state.query, state.filter, state.chosen)
  }
}

function knownBoardOf(
  entries: readonly AutoMemoryEntry[],
  query: string,
  requestedFilter: AutoMemoryBoardFilter,
  chosen: BoardChosen,
): AutoMemoryBoardView {
  const chips = chipsOf(entries)
  const filter = chips.some((chip) => chip.filter === requestedFilter) ? requestedFilter : "all"
  const isVisible = (entry: AutoMemoryEntry): boolean =>
    matchesFilter(entry, filter) && matchesAutoMemoryQuery(entry, query)
  const shown = entries.filter((entry) => isVisible(entry) || isPinned(chosen, entry.fileName))
  const shownGroups = GROUP_KINDS.flatMap((kind) => {
    const groupEntries = shown.filter((entry) => entry.indexed === (kind === "indexed"))
    return groupEntries.length === 0 ? [] : [{ kind, entries: groupEntries }]
  })
  const ordered = shownGroups.flatMap((group) => group.entries)
  // 選んでいた行が絞り込み・検索で消えたときも、名指しが無いときと同じ行（先頭）へ落ちる。
  const selected = ordered.find((entry) => isChosen(chosen, entry.fileName)) ?? ordered[0]
  const groups = shownGroups.map((group) => ({
    kind: group.kind,
    rows: group.entries.map((entry): AutoMemoryBoardRow => ({
      entry,
      optionId: autoMemoryOptionDomId(entry.fileName),
      selected: entry === selected,
      outOfFilter: !isVisible(entry),
    })),
  }))
  return {
    kind: "known",
    total: entries.length,
    filter,
    chips,
    groups,
    rows: groups.flatMap((group) => group.rows),
    ...(selected === undefined ? {} : { selected }),
  }
}

function chipsOf(entries: readonly AutoMemoryEntry[]): readonly AutoMemoryBoardChip[] {
  const unindexedCount = entries.filter((entry) => !entry.indexed).length
  return [
    { filter: "all", label: "すべて", count: entries.length },
    ...typeCountsOf(entries).map((type): AutoMemoryBoardChip => ({
      filter: `type:${type.label}`,
      label: type.label,
      count: type.count,
    })),
    ...(unindexedCount === 0
      ? []
      : [
          {
            filter: "unindexed",
            label: "索引に無い",
            count: unindexedCount,
          } satisfies AutoMemoryBoardChip,
        ]),
  ]
}

function matchesFilter(entry: AutoMemoryEntry, filter: AutoMemoryBoardFilter): boolean {
  if (filter === "all") {
    return true
  }
  if (filter === "unindexed") {
    return !entry.indexed
  }
  return filter === `type:${autoMemoryTypeLabel(entry.type)}`
}
