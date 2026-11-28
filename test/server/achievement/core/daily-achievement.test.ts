import { describe, expect, it } from "vitest"

import {
  dailyAchievementOf,
  dayDoneTasksOf,
  type DailyAchievementInput,
} from "../../../../src/server/achievement/core/daily-achievement.ts"
import type { DoneTask } from "../../../../src/shared/repository/task-summary.ts"
import { dateKey } from "../../../fixture/date-key.ts"

const RANGE = { startEpochMilliseconds: 100_000, endEpochMilliseconds: 200_000 }

function doneTask(
  id: string,
  summary: string,
  closedAtEpochMilliseconds: number,
  marks: Partial<Pick<DoneTask, "dropped" | "fromDraft">> = {},
): DoneTask {
  return {
    id,
    summary,
    dropped: false,
    fromDraft: false,
    ...marks,
    createdAtEpochMilliseconds: 0,
    closedAtEpochMilliseconds,
  }
}

const BASE: Omit<DailyAchievementInput, "done" | "registeredOn"> = {
  date: dateKey("2026-01-02"),
  today: dateKey("2026-01-02"),
  range: RANGE,
}

describe("dailyAchievementOf", () => {
  it("その日のうちに終えたタスクだけを拾う", () => {
    const result = dailyAchievementOf({
      ...BASE,
      done: [
        doneTask("T-001", "前の日", 50_000),
        doneTask("T-002", "今日", 150_000),
        doneTask("T-003", "次の日", 250_000),
      ],
      registeredOn: new Map(),
    })

    expect(result).toEqual({
      kind: "known",
      date: "2026-01-02",
      today: "2026-01-02",
      doneTasks: [{ id: "T-002", summary: "今日" }],
      graduations: [],
      milestones: [],
      diary: { kind: "none" },
    })
  })

  it("取り下げ・振り返り由来の課題も数え、画面へ配る応答に区分を載せない", () => {
    const result = dailyAchievementOf({
      ...BASE,
      done: [
        doneTask("T-001", "取り下げ", 150_000, { dropped: true }),
        doneTask("T-002", "由来", 160_000, { fromDraft: true }),
      ],
      registeredOn: new Map(),
    })

    expect(result).toMatchObject({
      doneTasks: [
        { id: "T-001", summary: "取り下げ" },
        { id: "T-002", summary: "由来" },
      ],
    })
    expect(JSON.stringify(result)).not.toMatch(/dropped|fromDraft/)
  })

  it("依頼文の材料は、その日の課題を閉じた時刻の順（同じ時刻は ID の順）に返す", () => {
    const tasks = dayDoneTasksOf({
      range: RANGE,
      done: [
        doneTask("T-003", "後", 190_000),
        doneTask("T-002", "同じ時刻の後", 150_000),
        doneTask("T-001", "同じ時刻の先", 150_000),
        doneTask("T-009", "前の日", 50_000),
      ],
    })

    expect(tasks.map((task) => task.id)).toEqual(["T-001", "T-002", "T-003"])
  })

  it("登録日の表から卒業を決める", () => {
    const result = dailyAchievementOf({
      ...BASE,
      done: [doneTask("T-001", "長く待った", 150_000)],
      registeredOn: new Map([["T-001", "2025-12-20"]]),
    })

    expect(result).toMatchObject({
      graduations: [{ id: "T-001", registeredOn: "2025-12-20", days: 13 }],
    })
  })
})
