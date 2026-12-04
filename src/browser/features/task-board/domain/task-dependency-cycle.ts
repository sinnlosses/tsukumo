// 一覧の中で、依存の待ちが輪になって永久に解けないタスクを見つける。

import type { TaskSummaryItem } from "../../../../shared/repository/task-summary.ts"

/**
 * `waitingFor` をたどって自分へ戻れるタスクの ID（2件以上の輪の全員と、自分を待つタスク）。
 * 輪へ向かって待つだけのタスクは入らない。状態は見ない。
 */
export function cyclicTaskIds(items: readonly TaskSummaryItem[]): ReadonlySet<string> {
  const waitingForOf = new Map(items.map((task) => [task.id, task.waitingFor]))
  return new Set(
    items.filter((task) => reaches(task.waitingFor, task.id, waitingForOf)).map((task) => task.id),
  )
}

function reaches(
  from: readonly string[],
  target: string,
  waitingForOf: ReadonlyMap<string, readonly string[]>,
): boolean {
  const seen = new Set<string>()
  const pending = [...from]
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    if (id === target) {
      return true
    }
    if (!seen.has(id)) {
      seen.add(id)
      pending.push(...(waitingForOf.get(id) ?? []))
    }
  }
  return false
}
