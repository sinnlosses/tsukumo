import { describe, expect, it } from "vitest"

import {
  createPresentSceneKeeper,
  type PresentSceneSource,
} from "../../../../src/server/session-driver/core/present-scene-keeper.ts"
import type { PresentSceneKind } from "../../../../src/shared/diagnostic/present-scene.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { requestEvent } from "../../../fixture/session-event.ts"
import { checkedTaskId } from "../../../fixture/task-id.ts"

// 値はすべて架空。

const HOUR = 3_600_000

const ASIDE: SessionEvent = { kind: "aside", text: "架空の補足", images: [], documents: [] }

const TURN_FINISHED: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }

function delegating(kind: "agent" | "shell"): SessionEvent {
  return {
    kind: "background-tasks-changed",
    tasks: [{ taskId: checkedTaskId("t-1"), kind, description: "架空の作業" }],
  }
}

/** 昼で、ほかの材料を読めない口。 */
const SOURCE: PresentSceneSource = {
  localHourAt: () => 12,
  earlierTimes: () => Promise.resolve({ requestTimes: [], asideTimes: [] }),
  doneToday: () => Promise.resolve({ kind: "unknown" }),
  nextTask: () => ({ kind: "none" }),
  draftBacklog: () => ({ kind: "unknown" }),
  estimateFit: () => ({}),
}

function keeperWith(source: PresentSceneSource = SOURCE) {
  let clock = 1_000 * HOUR
  const notified: (readonly PresentSceneKind[])[] = []
  const keeper = createPresentSceneKeeper(
    source,
    () => clock,
    (kinds) => {
      notified.push(kinds)
    },
  )
  return {
    keeper,
    notified,
    advance: (ms: number) => {
      clock += ms
    },
  }
}

describe("createPresentSceneKeeper", () => {
  it("同じ材料を2回続けて渡さない", async () => {
    const { keeper } = keeperWith()

    expect(await keeper.take()).toContain("- 時間帯: 昼")
    expect(await keeper.take()).toBe("")
  })

  it("観た依頼の時刻が、続けて働いた時間と前の依頼からの経過に効く", async () => {
    const { keeper, advance } = keeperWith()
    keeper.observe(requestEvent())
    await keeper.take()

    advance(13 * HOUR)
    keeper.observe(requestEvent())
    expect(await keeper.take()).toContain("- 前の依頼からの経過: 半日から1日")

    Array.from({ length: 5 }).forEach(() => {
      advance(25 * 60_000)
      keeper.observe(requestEvent())
    })
    expect(await keeper.take()).toBe(
      "いまの様子（tsukumo が添える。言うかどうかは任せる）\n- 続けて働いた時間: 2時間を超えた",
    )
  })

  it("半日を空けて送り直した依頼では、前の依頼からの経過を渡さない", async () => {
    const { keeper, advance } = keeperWith()
    const resent: SessionEvent = {
      kind: "request",
      text: "架空の依頼",
      images: [],
      documents: [],
      resent: true,
    }
    keeper.observe(requestEvent())
    await keeper.take()

    advance(13 * HOUR)
    keeper.observe(resent)

    expect(await keeper.take()).not.toContain("前の依頼からの経過")
  })

  it("conversation-cleared のあとは渡し直すが、依頼の時刻は残る", async () => {
    const { keeper, advance } = keeperWith()
    keeper.observe(requestEvent())
    advance(2 * HOUR)
    await keeper.take()

    keeper.observe({ kind: "conversation-cleared" })
    const again = await keeper.take()

    expect(again).toContain("- 時間帯: 昼")
    expect(again).toContain("- 続けて働いた時間: 2時間を超えた")
  })

  it("長い空きのあとの補足では、空き時間を続けて働いた時間に入れない", async () => {
    const { keeper, advance } = keeperWith()
    keeper.observe(requestEvent())
    await keeper.take()

    advance(15 * HOUR)
    keeper.observe(ASIDE)

    expect(await keeper.take()).not.toContain("続けて働いた時間")
  })

  it.each([
    ["委譲の返却", { kind: "turn-resumed" }],
    ["差し込み", { kind: "progress-nudged" }],
  ] as const)(
    "長い空きの直後の最初の入力が%sなら、次の依頼まで続けて働いた時間を渡さない",
    async (_, opening) => {
      const { keeper, advance } = keeperWith()
      keeper.observe(requestEvent())
      keeper.observe(TURN_FINISHED)
      await keeper.take()

      advance(15 * HOUR)
      expect(await keeper.take()).not.toContain("続けて働いた時間")

      keeper.observe(opening)
      keeper.observe(TURN_FINISHED)
      advance(10 * 60_000)
      expect(await keeper.take()).not.toContain("続けて働いた時間")
    },
  )

  it("委譲先が走ったままターンが閉じた時間は、空きにしない", async () => {
    const { keeper, advance } = keeperWith()
    keeper.observe(requestEvent())
    keeper.observe(delegating("agent"))
    keeper.observe(TURN_FINISHED)
    await keeper.take()

    advance(3 * HOUR)
    keeper.observe({ kind: "background-tasks-changed", tasks: [] })
    keeper.observe({ kind: "turn-resumed" })

    expect(await keeper.take()).toContain("- 続けて働いた時間: 3時間を超えた")
  })

  it("残っているのがシェルだけなら、ターンが閉じたあとは空き", async () => {
    const { keeper, advance } = keeperWith()
    keeper.observe(requestEvent())
    keeper.observe(delegating("shell"))
    keeper.observe(TURN_FINISHED)
    await keeper.take()

    advance(15 * HOUR)

    expect(await keeper.take()).not.toContain("続けて働いた時間")
  })

  it("組み直した会話の最後の出来事から長く空いて、依頼でない入力が届いたら渡さない", async () => {
    const { keeper } = keeperWith({
      ...SOURCE,
      earlierTimes: () =>
        Promise.resolve({
          requestTimes: [1_000 * HOUR - 15 * HOUR],
          asideTimes: [],
          lastActiveAt: 1_000 * HOUR - 15 * HOUR,
        }),
    })

    expect(await keeper.take()).not.toContain("続けて働いた時間")
  })

  it("ready でない使用量は覚えない", async () => {
    const { keeper } = keeperWith()
    await keeper.take()
    keeper.notePlanUsage({ kind: "unavailable" })
    expect(await keeper.take()).toBe("")

    keeper.notePlanUsage({
      kind: "ready",
      usage: { fiveHour: { utilization: 85 }, sevenDay: {}, modelWindows: [] },
    })
    expect(await keeper.take()).toContain("- 使用量の集計期間: 5時間の枠が8割を超えた")
  })

  it("組み直した依頼の時刻が、観た依頼の前に並ぶ", async () => {
    const start = 1_000 * HOUR - 3 * HOUR
    const { keeper } = keeperWith({
      ...SOURCE,
      earlierTimes: () =>
        Promise.resolve({
          requestTimes: Array.from({ length: 8 }, (_, index) => start + index * 25 * 60_000),
          asideTimes: [],
        }),
    })
    keeper.observe(requestEvent())

    expect(await keeper.take()).toContain("- 続けて働いた時間: 3時間を超えた")
  })

  it("渡したときだけ種類の語を知らせ、文面は知らせない", async () => {
    const { keeper, notified } = keeperWith({
      ...SOURCE,
      doneToday: () => Promise.resolve({ kind: "known", count: 2 }),
      nextTask: () => ({ kind: "known", id: "bd-a1" }),
    })

    await keeper.take()
    await keeper.take()

    expect(notified).toEqual([["time-band", "done-today", "next-task"]])
  })
})
