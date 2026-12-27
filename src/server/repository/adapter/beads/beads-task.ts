// Beads の課題を、組み込みの欄と metadata の `difficulty`・`loopable` からタスク一般の形（一覧の要約と、終えたタスク）に写す。
//
// ここはファイルI/Oも `bd` も持たない。

import { sortBy } from "remeda"

import {
  hasTaskStatus,
  type DoneTask,
  type TaskEpic,
  type TaskEpicProgress,
  type TaskLocation,
  type TaskStatus,
  type TaskSummaryItem,
  type TaskSummaryResult,
  type TaskSummaryStatus,
} from "../../../../shared/repository/task-summary.ts"
import type { BeadsIssue } from "./beads-port.ts"
import { CLOSED_TASK_DISPLAY_LIMIT } from "./beads.ts"

/**
 * 読めた一覧の結果。{@link taskSummaryItemsOfBeadsIssues} の一覧に、閉じた課題を上限で落とした件数
 * （落としていなければ 0）とエピックの並びを添える。エピックは一覧の行にも落とした件数にも数えない。
 */
export function knownTaskSummaryOfBeadsIssues(
  issues: readonly BeadsIssue[],
): Extract<TaskSummaryResult, { readonly kind: "known" }> {
  const tasks = taskIssuesOf(issues)
  const epicById = new Map<string, TaskEpic>(
    epicIssuesOf(issues).map((epic) => [epic.id, taskEpicOfBeadsIssue(epic)]),
  )
  const items = taskSummaryItemsOfBeadsIssues(issues, epicById)
  const closedCount = tasks.filter((issue) => issue.status === CLOSED_STATUS).length
  const omittedClosedCount = closedCount - shownClosedIssues(tasks).length
  const epics = epicProgressOfBeadsIssues(issues, items, epicById)
  return { kind: "known", items, omittedClosedCount, ...(epics.length > 0 && { epics }) }
}

/** 閉じた課題のうち閉じた時刻のあるものを、閉じた時刻の順に（同じ時刻なら ID の順に）並べる。 */
export function doneTasksOfBeadsIssues(issues: readonly BeadsIssue[]): readonly DoneTask[] {
  const done = taskIssuesOf(issues).flatMap((issue) =>
    issue.status === CLOSED_STATUS && issue.closedAtEpochMilliseconds !== undefined
      ? [
          {
            id: taskIdOfBeadsId(issue.id),
            summary: issue.title,
            dropped: issue.closeReason === "cancelled",
            fromDraft: issue.fromDraft === true,
            createdAtEpochMilliseconds: issue.createdAtEpochMilliseconds,
            closedAtEpochMilliseconds: issue.closedAtEpochMilliseconds,
          },
        ]
      : [],
  )
  return sortBy(done, [(task) => task.closedAtEpochMilliseconds, "asc"], [(task) => task.id, "asc"])
}

/**
 * Beads の課題の ID（小文字）を、tw がタスクID として見せる形にする。
 * tw の `to_task_id` と同じ型の番号つきの ID だけを大文字にし、ほかはそのまま返す。
 */
export function taskIdOfBeadsId(beadsId: string): string {
  return NUMBERED_BEADS_ID.test(beadsId) ? beadsId.toUpperCase() : beadsId
}

/** {@link taskIdOfBeadsId} の逆。番号つきの ID は小文字に戻し、ほかはそのまま返す。 */
export function beadsIdOfTaskId(taskId: string): string {
  const lower = taskId.toLowerCase()
  return NUMBERED_BEADS_ID.test(lower) ? lower : taskId
}

/**
 * タスクの一覧に出す要約。閉じていない課題はすべて出し、閉じた課題は `closedAtEpochMilliseconds`
 * の新しいものから {@link CLOSED_TASK_DISPLAY_LIMIT} 件と、閉じていない課題の `blockedBy` に入っているものを出す。
 * 並びは ID の番号の昇順で、番号の取れない ID は末尾に作った時刻の順（同じ時刻なら ID の順）。
 */
function taskSummaryItemsOfBeadsIssues(
  issues: readonly BeadsIssue[],
  epicById: ReadonlyMap<string, TaskEpic>,
): readonly TaskSummaryItem[] {
  const tasks = taskIssuesOf(issues)
  const unfinishedIssues = tasks.filter((issue) => issue.status !== CLOSED_STATUS)
  const closed = shownClosedIssues(tasks)
  const unfinished = new Set(
    issues.filter((issue) => issue.status !== CLOSED_STATUS).map((issue) => issue.id),
  )

  return sortBy(
    [...unfinishedIssues, ...closed],
    [(issue) => numberOfTaskId(issue.id) === undefined, "asc"],
    [(issue) => numberOfTaskId(issue.id) ?? 0, "asc"],
    [(issue) => issue.createdAtEpochMilliseconds, "asc"],
    [(issue) => issue.id, "asc"],
  ).map((issue) => taskSummaryItemOfBeadsIssue(issue, unfinished, epicById))
}

function taskIssuesOf(issues: readonly BeadsIssue[]): readonly BeadsIssue[] {
  return issues.filter((issue) => issue.isEpic !== true)
}

function epicIssuesOf(issues: readonly BeadsIssue[]): readonly BeadsIssue[] {
  return issues.filter((issue) => issue.isEpic === true)
}

function taskEpicOfBeadsIssue(epic: BeadsIssue): TaskEpic {
  return { id: taskIdOfBeadsId(epic.id), title: epic.title }
}

/** 親のうちエピックであるものの先頭。 */
function epicOfBeadsIssue(
  issue: BeadsIssue,
  epicById: ReadonlyMap<string, TaskEpic>,
): TaskEpic | undefined {
  return issue.parentIds?.map((id) => epicById.get(id)).find((epic) => epic !== undefined)
}

/**
 * 閉じていないエピックと、一覧の行（`items`）が属する閉じたエピックを、ID の番号の昇順で並べる。
 * 子の件数は一覧から落とした閉じた子も数える。
 */
function epicProgressOfBeadsIssues(
  issues: readonly BeadsIssue[],
  items: readonly TaskSummaryItem[],
  epicById: ReadonlyMap<string, TaskEpic>,
): readonly TaskEpicProgress[] {
  const epics = epicIssuesOf(issues)
  const tasks = taskIssuesOf(issues)
  const shownEpicIds = new Set(items.map((item) => item.epic?.id))

  return sortBy(
    epics.filter(
      (epic) => epic.status !== CLOSED_STATUS || shownEpicIds.has(taskIdOfBeadsId(epic.id)),
    ),
    [(epic) => numberOfTaskId(epic.id) ?? Number.POSITIVE_INFINITY, "asc"],
    [(epic) => epic.id, "asc"],
  ).map((epic) => {
    const shown = taskEpicOfBeadsIssue(epic)
    const children = tasks.filter((task) => epicOfBeadsIssue(task, epicById)?.id === shown.id)
    return {
      ...shown,
      childCount: children.length,
      doneCount: children.filter((task) => task.status === CLOSED_STATUS).length,
    }
  })
}

/** 一覧に出す閉じた課題。閉じた時刻の新しい上限の件数に、閉じていない課題が依存で指すものを足す。 */
function shownClosedIssues(issues: readonly BeadsIssue[]): readonly BeadsIssue[] {
  const closed = issues.filter((issue) => issue.status === CLOSED_STATUS)
  const recent = sortBy(closed, [(issue) => issue.closedAtEpochMilliseconds ?? 0, "desc"]).slice(
    0,
    CLOSED_TASK_DISPLAY_LIMIT,
  )
  const pointedAt = new Set(
    issues.filter((issue) => issue.status !== CLOSED_STATUS).flatMap((issue) => issue.blockedBy),
  )
  const recentIds = new Set(recent.map((issue) => issue.id))
  return [
    ...recent,
    ...closed.filter((issue) => pointedAt.has(issue.id) && !recentIds.has(issue.id)),
  ]
}

/** ID の末尾の番号。採番前の ID（`gh-new-…` など）のように番号で終わらない ID は `undefined`。 */
function numberOfTaskId(id: string): number | undefined {
  const matched = /^[A-Za-z]+-(\d+)$/.exec(id)
  return matched?.[1] === undefined ? undefined : Number(matched[1])
}

const NUMBERED_BEADS_ID = /^(?:t-\d{3,}|gh-\d+|[a-z][a-z0-9_]+-\d+)$/

/** 依存のうち `unfinished`（閉じていない課題の ID）に無いもの（閉じた課題・課題に無い ID）は着手を止めない。 */
function taskSummaryItemOfBeadsIssue(
  issue: BeadsIssue,
  unfinished: ReadonlySet<string>,
  epicById: ReadonlyMap<string, TaskEpic>,
): TaskSummaryItem {
  const status = taskStatusOf(issue)
  return {
    id: taskIdOfBeadsId(issue.id),
    summary: issue.title,
    status,
    ...(issue.fromIntake === true && hasTaskStatus({ status }, "draft") && { fromIntake: true }),
    dependencies: issue.blockedBy.map(taskIdOfBeadsId),
    waitingFor:
      issue.status === CLOSED_STATUS
        ? []
        : issue.blockedBy.filter((id) => unfinished.has(id)).map(taskIdOfBeadsId),
    labels: issue.labels,
    difficulty: issue.difficulty,
    loopable: issue.loopable,
    workRepo: issue.workRepo,
    epic: epicOfBeadsIssue(issue, epicById),
    importance: issue.importance,
    urgency: issue.urgency,
    body: bodyOfBeadsIssue(issue),
    location: locationOfBeadsIssue(issue),
    createdAtEpochMilliseconds: issue.createdAtEpochMilliseconds,
  }
}

/** ドラフトの印は、着手前（`open`・`deferred`）の課題でだけ状態になる。 */
function taskStatusOf(issue: BeadsIssue): TaskSummaryStatus {
  if (issue.draft && (issue.status === "open" || issue.status === "deferred")) {
    return { kind: "known", status: "draft" }
  }
  const status = TASK_STATUS_OF_BEADS_STATUS.get(issue.status)
  return status === undefined ? { kind: "other", raw: issue.status } : { kind: "known", status }
}

/** 課題の `external_ref` が `https://` で始まる URL のときだけそれを保存先にする。 */
function locationOfBeadsIssue(issue: BeadsIssue): TaskLocation {
  return issue.externalRef !== undefined && issue.externalRef.startsWith("https://")
    ? { kind: "issue", url: issue.externalRef }
    : { kind: "none" }
}

/**
 * `description` を見出しを付けずに置き、`acceptance_criteria`・`notes` をこの順に見出しを付けて続ける。
 * 中身が空の欄は見出しごと出さない。
 */
function bodyOfBeadsIssue(issue: BeadsIssue): string {
  const blocks = [
    trimNewlines(issue.description),
    sectionOf(ACCEPTANCE_HEADING, issue.acceptanceCriteria),
    sectionOf(NOTES_HEADING, issue.notes),
  ].filter((block) => block !== "")
  return blocks.length === 0 ? "" : `${blocks.join("\n\n")}\n`
}

function sectionOf(heading: string, content: string): string {
  const trimmed = trimNewlines(content)
  return trimmed === "" ? "" : `${heading}\n\n${trimmed}`
}

/** 改行だけを前後から落とす（字下げなどほかの空白は残す）。 */
function trimNewlines(value: string): string {
  return value.replace(/^\n+/, "").replace(/\n+$/, "")
}

const ACCEPTANCE_HEADING = "## 受け入れ条件"
const NOTES_HEADING = "## メモ"

const CLOSED_STATUS = "closed"

/** Beads の組み込みの状態の読み替え。表に無い状態は Beads の語のまま出す。 */
const TASK_STATUS_OF_BEADS_STATUS: ReadonlyMap<string, TaskStatus> = new Map([
  ["open", "todo"],
  ["in_progress", "doing"],
  ["deferred", "hold"],
  [CLOSED_STATUS, "done"],
] satisfies readonly (readonly [string, TaskStatus])[])
