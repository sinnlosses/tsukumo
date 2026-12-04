// サイドバーと一覧モードの並びを状態の段に分ける。段は状態の kind で決める。

import type { BoardEntry } from "./task-board-content.ts"
import type { TaskStage, TaskStateKind } from "./task-board-view.ts"

export type TaskStageGroup = {
  readonly stage: TaskStage
  readonly entries: readonly BoardEntry[]
}

export const TASK_STAGE_LABEL = {
  now: "いま",
  next: "つぎ",
  waiting: "待ち",
  draft: "ドラフト",
  done: "済み",
} as const satisfies Record<TaskStage, string>

const STAGE_ORDER = [
  "now",
  "next",
  "waiting",
  "draft",
  "done",
] as const satisfies readonly TaskStage[]

/** 段ごとの並び。上の順で、0件の段は含めない。段の中は渡された順で、済みの段だけ番号の降順。 */
export function stageTasks(entries: readonly BoardEntry[]): readonly TaskStageGroup[] {
  return STAGE_ORDER.flatMap((stage) => {
    const inStage = entries.filter((entry) => stageOf(entry.state.kind) === stage)
    if (inStage.length === 0) {
      return []
    }
    return [{ stage, entries: stage === "done" ? sortByNumberDescending(inStage) : inStage }]
  })
}

function stageOf(kind: TaskStateKind): TaskStage {
  switch (kind) {
    case "doing":
      return "now"
    case "ready":
      return "next"
    case "blocked":
    case "hold":
    case "other":
      return "waiting"
    case "draft":
      return "draft"
    case "done":
      return "done"
  }
}

/** 番号が取れない ID は渡された順のまま末尾に置く。 */
function sortByNumberDescending(entries: readonly BoardEntry[]): readonly BoardEntry[] {
  const numbered = entries.filter((entry) => TRAILING_NUMBER.test(entry.task.id))
  const unnumbered = entries.filter((entry) => !TRAILING_NUMBER.test(entry.task.id))
  return [...numbered.toSorted((a, b) => numberOf(b.task.id) - numberOf(a.task.id)), ...unnumbered]
}

const TRAILING_NUMBER = /(\d+)$/

function numberOf(id: string): number {
  return Number(TRAILING_NUMBER.exec(id)?.[1])
}
