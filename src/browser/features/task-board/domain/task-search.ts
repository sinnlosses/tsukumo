// サイドバーの探す欄。段ごとの絞り込み・題の当たり範囲・↑↓ の位置。

import type { CodeSpanPart } from "../../../domain/code-span.ts"
import { foldForSearch } from "../../../utils/search-fold.ts"
import type { BoardEntry } from "./task-board-content.ts"
import { matchesQuery } from "./task-board-filter.ts"
import { stageTasks, type TaskStageGroup } from "./task-stage.ts"

export type MatchedPart = {
  readonly kind: "text" | "code"
  readonly text: string
  readonly matched: boolean
}

/** 語に当たるタスクだけを残した段の並び。当たりの無い段は含めず、空の語は stageTasks と同じ。 */
export function searchStages(
  entries: readonly BoardEntry[],
  query: string,
): readonly TaskStageGroup[] {
  return stageTasks(entries).flatMap((group) => {
    const matched = group.entries.filter((entry) => matchesQuery(entry.task, query))
    return matched.length === 0 ? [] : [{ stage: group.stage, entries: matched }]
  })
}

/** 絞っているか。matchesQuery の空判定と同じく前後の空白は無視する。 */
export function isSearching(query: string): boolean {
  return query.trim() !== ""
}

/** 題の片を語に当たる範囲で割る。コードの片の境界をまたぐ当たりは、片ごとに割れる。 */
export function titleMatchParts(
  parts: readonly CodeSpanPart[],
  query: string,
): readonly MatchedPart[] {
  const needle = foldForSearch(query.trim())
  if (needle === "") {
    return parts.map((part) => ({ ...part, matched: false }))
  }
  const whole = parts.map((part) => part.text).join("")
  const hit = matchedFlags(whole, needle)
  let offset = 0
  return parts.flatMap((part) => {
    const start = offset
    offset += part.text.length
    return runsOf(part, hit.slice(start, offset))
  })
}

/** 当たりの並びの中の位置を動かす。端で止まり、当たりが0件なら -1。範囲外からの ↓ は先頭へ。 */
export function moveActiveIndex(current: number, delta: 1 | -1, count: number): number {
  if (count <= 0) {
    return -1
  }
  if (current < 0 || current >= count) {
    return delta === 1 ? 0 : count - 1
  }
  return Math.min(count - 1, Math.max(0, current + delta))
}

/** 畳むと長さが変わる字があるので、1字ずつ畳んで元の字の範囲を記録し、当たりを元の字の位置へ写す。 */
function matchedFlags(whole: string, needle: string): readonly boolean[] {
  let folded = ""
  const sources: { readonly start: number; readonly end: number }[] = []
  let offset = 0
  for (const char of whole) {
    const piece = foldForSearch(char)
    const source = { start: offset, end: offset + char.length }
    folded += piece
    for (let index = 0; index < piece.length; index += 1) {
      sources.push(source)
    }
    offset += char.length
  }
  const flags = Array.from({ length: whole.length }, () => false)
  let from = folded.indexOf(needle)
  while (from !== -1) {
    for (const source of sources.slice(from, from + needle.length)) {
      flags.fill(true, source.start, source.end)
    }
    from = folded.indexOf(needle, from + needle.length)
  }
  return flags
}

function runsOf(part: CodeSpanPart, flags: readonly boolean[]): readonly MatchedPart[] {
  const runs: MatchedPart[] = []
  let begin = 0
  for (let index = 1; index <= part.text.length; index += 1) {
    if (index === part.text.length || flags[index] !== flags[begin]) {
      runs.push({
        kind: part.kind,
        text: part.text.slice(begin, index),
        matched: flags[begin] === true,
      })
      begin = index
    }
  }
  return runs
}
