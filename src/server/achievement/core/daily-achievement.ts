// 読み終えた Beads の閉じた課題から、1日ぶんの成果（`DailyAchievement` の `known`）を組み立てる純関数。
// ローカルの日の範囲は呼び出し側から受け取り、ここでは OS のタイムゾーンを読まない。

import { sortBy } from "remeda"

import type { DailyAchievement } from "../../../shared/achievement/achievement.ts"
import type { DateKey } from "../../../shared/diary/date-key.ts"
import type { DoneTask } from "../../../shared/repository/task-summary.ts"
import { taskMilestoneOf } from "./done-task.ts"
import { graduationsOf } from "./graduation.ts"

export type DailyAchievementInput = {
  readonly date: DateKey
  readonly today: DateKey
  readonly range: { readonly startEpochMilliseconds: number; readonly endEpochMilliseconds: number }
  /** 終えたタスク（その日の一覧はこの順のまま出す）。 */
  readonly done: readonly DoneTask[]
  /** タスクID → 登録日の日付キー。 */
  readonly registeredOn: ReadonlyMap<string, string>
}

/**
 * その日に終えたタスクを、閉じた時刻の順（同じ時刻なら ID の順）に返す。
 * 範囲の絞りは {@link dailyAchievementOf} の `doneTasks` と同じ。
 */
export function dayDoneTasksOf(
  input: Pick<DailyAchievementInput, "range" | "done">,
): readonly DoneTask[] {
  return sortBy(
    doneWithin(input),
    [(task) => task.closedAtEpochMilliseconds, "asc"],
    [(task) => task.id, "asc"],
  )
}

/** 日記は日記が持つ一覧なので、`diary` は常に「まだ振り返っていない」で返し、実際の値は配線層が差し替える。 */
export function dailyAchievementOf(input: DailyAchievementInput): DailyAchievement {
  const doneInRange = doneWithin(input)
  const doneTasks = doneInRange.map(({ id, summary }) => ({ id, summary }))
  const milestone = taskMilestoneOf(
    doneInRange,
    input.done.filter((task) => task.closedAtEpochMilliseconds < input.range.startEpochMilliseconds)
      .length,
  )
  return {
    kind: "known",
    date: input.date,
    today: input.today,
    doneTasks,
    graduations: graduationsOf(doneTasks, input.registeredOn, input.date),
    milestones: milestone === undefined ? [] : [milestone],
    diary: { kind: "none" },
  }
}

/** `range`（開始を含み、終わりを含まない）のあいだに終えたタスクを、`done` の順のまま返す。 */
function doneWithin({
  range,
  done,
}: Pick<DailyAchievementInput, "range" | "done">): readonly DoneTask[] {
  return done.filter(
    (task) =>
      task.closedAtEpochMilliseconds >= range.startEpochMilliseconds &&
      task.closedAtEpochMilliseconds < range.endEpochMilliseconds,
  )
}
