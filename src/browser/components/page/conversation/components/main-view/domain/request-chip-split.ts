// 依頼の文面を、札（slash コマンド・箱）と地の文に分ける。全文には元の文面が残る（こちらは `turnRequestLines`）。
//
// コマンドと箱を除いた残りが ID と空白だけなら `task-chips`（札の列に ID と題を出す）。
// 字が1字でもあれば `prose` で、ID は書かれた字のまま地の文の中の要素に残す（文が壊れない）。
//
// タスクの札は、依頼の中の語のうち、読めているタスクの一覧にある ID と大文字小文字を無視して一致したものだけ。
// 一覧が読めていないときと、一覧に無い ID らしい語は札にしない。
// URL・パスの一部（前後が `/`・`:`・`#`・`?`・`=` に接する語）も札にせず、地の文に残す。
// ただし直後の `:` は、その次が空白か行末なら URL の目印に数えない（「T-1: 直す」の書き方は札にする）。
// バッククォートに接する語はコードとして囲まれた字なので、札にせず字のまま残す。

import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../../../../shared/repository/task-summary.ts"
import {
  splitMapBoxMention,
  type MapBoxBadgeValue,
} from "../../../../../../features/architecture-map/map-box-mention.ts"
import { LEADING_COMMAND } from "../../../domain/leading-command.ts"
import { turnRequestLines } from "../../../domain/turn-title.ts"

export type RequestChipTask = {
  readonly id: string
  readonly summary: string
}

export type RequestProseSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "task"; readonly text: string; readonly task: RequestChipTask }

export type RequestChips = {
  /** 先頭の slash コマンド（`/next-task`）。名前空間（`plugin:`）は落とす。無ければ undefined。 */
  readonly command?: string
  /** 頭の1行が指す箱。 */
  readonly mapBox?: MapBoxBadgeValue
} & (
  | { readonly kind: "task-chips"; readonly tasks: readonly RequestChipTask[] }
  | { readonly kind: "prose"; readonly segments: readonly RequestProseSegment[] }
)

const WORD = /[A-Za-z0-9_]+(?:[-.][A-Za-z0-9_]+)*/g
const URL_PART_NEIGHBOR = /[/:#?=]/

export function requestChips(text: string, tasks?: TaskSummaryResult): RequestChips {
  let lines = turnRequestLines({ text, images: [], documents: [] })

  let command: string | undefined
  const first = lines[0]
  const commandMatch = first === undefined ? undefined : (LEADING_COMMAND.exec(first) ?? undefined)
  if (first !== undefined && commandMatch !== undefined) {
    const name = (commandMatch[1] ?? "").replace(/^[^:]*:/, "")
    command = `/${name}`
    lines = [first.slice(commandMatch[0].length).trimStart(), ...lines.slice(1)]
  }

  const mentionIndex = command === undefined ? 0 : 1
  const mapBox = splitMapBoxMention(lines[mentionIndex] ?? "").badge
  if (mapBox !== undefined) {
    lines = lines.filter((_, index) => index !== mentionIndex)
  }

  const known = new Map<string, TaskSummaryItem>()
  if (tasks?.kind === "known") {
    for (const item of tasks.items) {
      known.set(item.id.toLowerCase(), item)
    }
  }

  const segments: RequestProseSegment[] = []
  const pushText = (piece: string): void => {
    if (piece === "") {
      return
    }
    const last = segments.at(-1)
    if (last?.kind === "text") {
      segments[segments.length - 1] = { kind: "text", text: last.text + piece }
    } else {
      segments.push({ kind: "text", text: piece })
    }
  }

  trimBlankLines(lines).forEach((line, lineIndex) => {
    if (lineIndex > 0) {
      pushText("\n")
    }
    let cursor = 0
    for (const match of line.matchAll(WORD)) {
      const word = match[0]
      const offset = match.index
      const item = known.get(word.toLowerCase())
      const before = line.charAt(offset - 1)
      const after = line.charAt(offset + word.length)
      const afterIsUrlMark =
        after === ":"
          ? !/^\s?$/.test(line.charAt(offset + word.length + 1))
          : URL_PART_NEIGHBOR.test(after)
      const partOfUrl = URL_PART_NEIGHBOR.test(before) || afterIsUrlMark
      const inCode = before === "`" || after === "`"
      if (item === undefined || partOfUrl || inCode) {
        continue
      }
      pushText(line.slice(cursor, offset))
      segments.push({ kind: "task", text: word, task: { id: item.id, summary: item.summary } })
      cursor = offset + word.length
    }
    pushText(line.slice(cursor))
  })

  const head = { command, ...(mapBox === undefined ? {} : { mapBox }) }
  const onlyTasks = segments.every(
    (segment) => segment.kind === "task" || segment.text.trim() === "",
  )
  if (!onlyTasks) {
    return { ...head, kind: "prose", segments }
  }
  const found: RequestChipTask[] = []
  for (const segment of segments) {
    if (segment.kind === "task" && !found.some((chip) => chip.id === segment.task.id)) {
      found.push(segment.task)
    }
  }
  return { ...head, kind: "task-chips", tasks: found }
}

/** 前後の空行を落とし、字下げは残す。 */
function trimBlankLines(lines: readonly string[]): readonly string[] {
  const first = lines.findIndex((line) => line.trim() !== "")
  const last = lines.findLastIndex((line) => line.trim() !== "")
  return first === -1 ? [] : lines.slice(first, last + 1)
}
