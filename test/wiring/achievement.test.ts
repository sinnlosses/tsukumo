import { describe, expect, it } from "vitest"

import { wireFictionalAchievement } from "../fixture/wire-achievement.ts"

function wireWithThrowingClock() {
  // 読みの最初の1回（今日を決める）だけ投げ、足跡の時刻は取れるようにする。
  let calls = 0
  const now = (): number => {
    calls += 1
    if (calls === 1) {
      throw new RangeError("fictional clock failure")
    }
    return 1_000
  }
  return wireFictionalAchievement(now)
}

describe("wireAchievement の rpc", () => {
  it("1日ぶんの読みが投げたら unavailable を返し、足跡を残す", async () => {
    const { rpc, entries } = wireWithThrowingClock()

    expect(await rpc.readAchievementDay({ kind: "today" })).toEqual({ kind: "unavailable" })
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      flow: "swallowed-failure",
      place: { feature: "achievement", place: "read-day" },
      errorName: "RangeError",
    })
  })

  it("Beads が無ければ、今日終えた数は unknown", async () => {
    const { doneToday } = wireFictionalAchievement()

    expect(await doneToday()).toEqual({ kind: "unknown" })
  })

  it("暦の読みが投げたら unavailable を返し、足跡を残す", async () => {
    const { rpc, entries } = wireWithThrowingClock()

    expect(await rpc.readAchievementCalendar()).toEqual({ kind: "unavailable" })
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      place: { feature: "achievement", place: "read-calendar" },
    })
  })
})
