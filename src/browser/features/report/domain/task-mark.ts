// タスクの依存図のカード1枚に描く値（題・状態の印・属性の行）を、タスクの保存先の一覧から引く。

import {
  type TaskLoopable,
  type TaskStatus,
  type TaskSummaryItem,
  type TaskSummaryResult,
  taskReadiness,
} from "../../../../shared/repository/task-summary.ts"

/** `todo` は待ちの有無で 2 つに分かれ、ほかの状態は同じ名前の印になる。 */
export type TaskMarkKind = "ready" | "waiting" | Exclude<TaskStatus, "todo">

export type TaskMarkRole = "ok" | "warn" | "emphasis" | "quiet"

export type TaskMark = {
  readonly kind: TaskMarkKind
  readonly symbol: string
  readonly label: string
  readonly role: TaskMarkRole
}

export type TaskView =
  | {
      readonly kind: "listed"
      /** 保存先の表記の ID。タスクのモーダルを開くときに渡す。 */
      readonly id: string
      readonly summary: string
      readonly mark?: TaskMark
      /** 「難しさ opus・ループ可」の形。属性の無い課題では空。 */
      readonly attributes: string
    }
  | { readonly kind: "bare" }

const TASK_MARKS = {
  ready: { symbol: "●", label: "着手可能", role: "emphasis" },
  waiting: { symbol: "○", label: "依存の完了待ち", role: "quiet" },
  doing: { symbol: "◐", label: "着手中", role: "emphasis" },
  hold: { symbol: "‖", label: "保留", role: "warn" },
  draft: { symbol: "◇", label: "ドラフト", role: "quiet" },
  done: { symbol: "✓", label: "完了", role: "ok" },
} as const satisfies Record<TaskMarkKind, Omit<TaskMark, "kind">>

const LOOPABLE_WORDS = { Y: "ループ可", N: "手で進める" } as const satisfies Record<
  TaskLoopable,
  string
>

/**
 * 一覧から ID の大文字小文字を無視して 1 件を引く。一覧に無い・読めない・読み込み中は ID だけを描く `bare`。
 * 状態の印の待ちの有無は保存先の待ち（`waitingFor`）で決め、語彙の外の状態には印を付けない。
 */
export function taskViewOf(tasks: TaskSummaryResult, id: string): TaskView {
  if (tasks.kind !== "known") {
    return { kind: "bare" }
  }
  const item = tasks.items.find((candidate) => candidate.id.toLowerCase() === id.toLowerCase())
  if (item === undefined) {
    return { kind: "bare" }
  }
  const markKind = taskMarkKindOf(item)
  return {
    kind: "listed",
    id: item.id,
    summary: item.summary,
    ...(markKind === "unmarked" ? {} : { mark: { kind: markKind, ...TASK_MARKS[markKind] } }),
    attributes: attributesOf(item),
  }
}

function taskMarkKindOf(item: TaskSummaryItem): TaskMarkKind | "unmarked" {
  if (item.status.kind !== "known") {
    return "unmarked"
  }
  if (item.status.status !== "todo") {
    return item.status.status
  }
  return taskReadiness(item)?.kind === "blocked" ? "waiting" : "ready"
}

/** タスクのモーダルの属性と同じ語。 */
function attributesOf(item: TaskSummaryItem): string {
  return [
    item.difficulty === undefined ? "" : `難しさ ${item.difficulty}`,
    item.loopable === undefined ? "" : LOOPABLE_WORDS[item.loopable],
  ]
    .filter((word) => word !== "")
    .join("・")
}
