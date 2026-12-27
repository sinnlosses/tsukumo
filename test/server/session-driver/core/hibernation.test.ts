import { describe, expect, it } from "vitest"

import {
  createHibernatingDriver,
  type DriverBeginning,
  type LaunchSettings,
} from "../../../../src/server/session-driver/core/hibernation.ts"
import type {
  AwakeDriver,
  SessionStart,
} from "../../../../src/server/session-driver/core/session-driver.ts"
import type { HibernationFootprint } from "../../../../src/shared/diagnostic/hibernation.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import type { PlanUsageReport } from "../../../../src/shared/usage/plan-usage.ts"
import { readyContextUsage } from "../../../fixture/context-usage.ts"
import { isPending } from "../../../fixture/pending-promise.ts"
import { notApplicablePlanUsage, readyPlanUsage } from "../../../fixture/plan-usage.ts"
import {
  createStubDriver,
  outgoingPrompt,
  type StubDriver,
} from "../../../fixture/session-driver.ts"
import { sessionInfoEvent } from "../../../fixture/session-event.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { checkedToolUseId } from "../../../fixture/tool-use-id.ts"

const SETTINGS: LaunchSettings = { model: "opus", effort: "high", permissionMode: "default" }

const SESSION_ENDED: SessionEvent = { kind: "session-ended", reason: "架空の終わり" }

const DORMANT: SessionEvent = { kind: "driver-dormancy-changed", dormant: true }

const AWAKENED: SessionEvent = { kind: "driver-dormancy-changed", dormant: false }

const SPEAK_CALLED: SessionEvent = {
  kind: "speak-called",
  toolUseId: checkedToolUseId("toolu_1"),
  speech: { kind: "speech", text: "架空のセリフ", expression: "default" },
}

type Launched = {
  readonly start: SessionStart
  readonly settings: LaunchSettings
  readonly stub: StubDriver
}

/**
 * 起こすたびに代役の駆動を1つ作って覚える、休止のラッパー。時計は手で進める。
 * `planUsage` を渡すと、中の駆動のプラン使用量はその値を返す。
 */
function hibernating(
  start: SessionStart = { kind: "new" },
  planUsage: PlanUsageReport = readyPlanUsage(),
  begins: DriverBeginning = "awake",
): {
  readonly driver: ReturnType<typeof createHibernatingDriver>
  readonly launched: Launched[]
  readonly received: SessionEvent[]
  readonly footprints: HibernationFootprint[]
  readonly advance: (ms: number) => void
  readonly inner: (index: number) => StubDriver
} {
  let clock = 0
  const launched: Launched[] = []
  const received: SessionEvent[] = []
  const footprints: HibernationFootprint[] = []
  const driver = createHibernatingDriver({
    launch: (launchStart, settings, onEvent) => {
      const stub = createStubDriver()
      stub.attach(onEvent)
      launched.push({ start: launchStart, settings, stub })
      return { ...stub.driver, readPlanUsage: () => Promise.resolve(planUsage) }
    },
    start,
    begins,
    settings: SETTINGS,
    onEvent: (event) => received.push(event),
    now: () => clock,
    diagnose: (footprint) => footprints.push(footprint),
  })
  return {
    driver,
    launched,
    received,
    footprints,
    advance: (ms) => {
      clock += ms
    },
    inner: (index) => {
      const entry = launched[index]
      if (entry === undefined) {
        throw new Error(`${index} 番目の中の駆動は起きていない`)
      }
      return entry.stub
    },
  }
}

describe("createHibernatingDriver", () => {
  it("休止すると中の駆動を閉じ、次の依頼で最後の session-info のセッションを resume で起こして送る", () => {
    const { driver, launched, inner } = hibernating()
    inner(0).emit(sessionInfoEvent({ sessionId: checkedSessionId("s-old") }))
    inner(0).emit(sessionInfoEvent({ sessionId: checkedSessionId("s-cleared") }))

    driver.hibernate({})

    expect(inner(0).calls).toEqual(["close"])
    expect(launched).toHaveLength(1)

    driver.prompt(outgoingPrompt("架空の依頼"), "request")

    expect(launched.map(({ start }) => start)).toEqual([
      { kind: "new" },
      { kind: "resume", sessionId: "s-cleared" },
    ])
    expect(inner(1).calls).toEqual(["prompt:request:架空の依頼"])
  })

  it("session-info が届く前に休止した部屋は、最初の起こし方のまま起こす", () => {
    const { driver, launched } = hibernating()

    driver.hibernate({})
    driver.promptWithoutRecord("架空の合図")

    expect(launched.map(({ start }) => start)).toEqual([{ kind: "new" }, { kind: "new" }])
    expect(launched[1]?.stub.calls).toEqual(["promptWithoutRecord:架空の合図"])
  })

  it("起こす実行設定は、起こしたときの値に休止に入った時点の carry と休止中の切り替えを重ねたもの", async () => {
    const { driver, launched } = hibernating()

    driver.hibernate({ model: "claude-opus-4-1", effort: "max" })
    await driver.setPermissionMode("plan")
    driver.prompt(outgoingPrompt("架空の依頼"), "request")

    expect(launched.map(({ settings }) => settings)).toEqual([
      SETTINGS,
      { model: "claude-opus-4-1", effort: "max", permissionMode: "plan" },
    ])
  })

  it("休止中の切り替えは起こさず、起きているときと同じ確認のイベントを流す", async () => {
    const { driver, launched, received } = hibernating()
    driver.hibernate({})

    await driver.setModel("sonnet")
    await driver.setEffort("low")
    await driver.setPermissionMode("acceptEdits")

    expect(launched).toHaveLength(1)
    expect(received).toEqual([
      DORMANT,
      { kind: "model-changed", model: "sonnet" },
      { kind: "effort-changed", effort: "low" },
      { kind: "permission-mode-changed", mode: "acceptEdits" },
    ])
  })

  it("休止中の読み取り・答え・中断は起こさず、内訳は起きていたときに最後に読めた値を返す", async () => {
    const { driver, launched, inner } = hibernating()
    await driver.readContextUsage()
    driver.hibernate({})

    expect(await driver.readContextUsage()).toEqual(readyContextUsage())
    expect(driver.answer("toolu_1", { kind: "allow" })).toBe(false)
    expect(driver.pending()).toEqual([])
    expect(driver.ended()).toBe(false)
    await driver.interrupt()
    expect(await driver.readSessionDigest(checkedSessionId("s-1"))).toMatchObject({
      kind: "known",
    })

    expect(launched).toHaveLength(1)
    expect(inner(0).calls).toEqual(["readContextUsage", "close", "readSessionDigest:s-1"])
  })

  it("代の始めから一度も内訳を読まずに休止すると、休止中は hibernating を返す", async () => {
    const { driver } = hibernating()
    driver.hibernate({})

    expect(await driver.readContextUsage()).toEqual({ kind: "hibernating" })
  })

  it("休止中のプラン使用量は、起きていたときに最後に読めた値を読めた時刻つきで返す", async () => {
    const { driver, advance } = hibernating()
    advance(7000)
    expect(await driver.readPlanUsage()).toEqual(readyPlanUsage())
    driver.hibernate({})
    advance(60_000)

    expect(await driver.readPlanUsage()).toEqual({ ...readyPlanUsage(), takenAt: 7000 })
  })

  it("休止中のプラン使用量は、最後が「該当しない」ならそのまま返し、一度も読まずに休止すれば hibernating を返す", async () => {
    const notApplicable = hibernating(undefined, notApplicablePlanUsage())
    await notApplicable.driver.readPlanUsage()
    notApplicable.driver.hibernate({})
    const neverRead = hibernating()
    neverRead.driver.hibernate({})

    expect(await notApplicable.driver.readPlanUsage()).toEqual(notApplicablePlanUsage())
    expect(await neverRead.driver.readPlanUsage()).toEqual({ kind: "hibernating" })
  })

  it("起きているあいだに「取れない」が返っても、休止中は最後に読めた値を返す", async () => {
    const reports: PlanUsageReport[] = [readyPlanUsage(), { kind: "unavailable" }]
    let clock = 0
    const driver = createHibernatingDriver({
      launch: (): AwakeDriver => ({
        ...createStubDriver().driver,
        readPlanUsage: () => Promise.resolve(reports.shift() ?? { kind: "unavailable" }),
      }),
      start: { kind: "new" },
      begins: "awake",
      settings: SETTINGS,
      onEvent: () => {},
      now: () => clock,
      diagnose: () => {},
    })
    clock = 3000
    await driver.readPlanUsage()
    clock = 9000
    await driver.readPlanUsage()
    driver.hibernate({})

    expect(await driver.readPlanUsage()).toEqual({ ...readyPlanUsage(), takenAt: 3000 })
  })

  it("休止で始めると、設定の変更や使用量の読み取りでは起こさず、最初の依頼で渡した ID の resume を1度だけ起こす", async () => {
    const start: SessionStart = { kind: "resume", sessionId: checkedSessionId("saved-session") }
    const { driver, launched, inner } = hibernating(start, readyPlanUsage(), "dormant")
    await driver.setModel("sonnet")
    await driver.readPlanUsage()
    await driver.readContextUsage()
    await driver.readSessionDigest(checkedSessionId("saved-session"))
    expect(launched).toEqual([])
    expect(driver.ended()).toBe(false)

    driver.prompt(outgoingPrompt("架空の依頼"), "request")
    driver.prompt(outgoingPrompt("次の架空の依頼"), "request")

    expect(launched).toMatchObject([{ start, settings: { ...SETTINGS, model: "sonnet" } }])
    expect(inner(0).calls).toEqual(["prompt:request:架空の依頼", "prompt:request:次の架空の依頼"])
  })

  it("閉じた中の駆動があとから流すイベントは捨て、起こし直した駆動のイベントだけを流す", () => {
    const { driver, received, inner } = hibernating()
    driver.hibernate({})
    inner(0).emit(SESSION_ENDED)
    driver.prompt(outgoingPrompt("架空の依頼"), "request")
    inner(0).emit({ kind: "pending-changed", pending: [] })
    inner(1).emit(sessionInfoEvent())

    expect(received).toEqual([DORMANT, AWAKENED, sessionInfoEvent()])
  })

  it("休止で始めると休止を知らせ、2度目の休止では知らせず、起こしたら依頼を渡す前に起きたと知らせる", () => {
    const received: SessionEvent[] = []
    const callsAtAwakening: (readonly string[])[] = []
    const stub = createStubDriver()
    const driver = createHibernatingDriver({
      launch: () => stub.driver,
      start: { kind: "new" },
      begins: "dormant",
      settings: SETTINGS,
      onEvent: (event) => {
        received.push(event)
        if (event.kind === "driver-dormancy-changed" && !event.dormant) {
          callsAtAwakening.push([...stub.calls])
        }
      },
      now: () => 0,
      diagnose: () => {},
    })
    expect(received).toEqual([DORMANT])

    driver.hibernate({})
    expect(received).toEqual([DORMANT])

    driver.prompt(outgoingPrompt("架空の依頼"), "request")
    expect(received).toEqual([DORMANT, AWAKENED])
    expect(callsAtAwakening).toEqual([[]])
    expect(stub.calls).toEqual(["prompt:request:架空の依頼"])
  })

  it("起こすのに失敗したら、起きたと知らせずに休止のまま残り、次の依頼でもう一度起こす", () => {
    const received: SessionEvent[] = []
    const stub = createStubDriver()
    const launches = [
      (): AwakeDriver => {
        throw new Error("架空の起動の失敗")
      },
      (): AwakeDriver => stub.driver,
    ]
    const driver = createHibernatingDriver({
      launch: () => launches.shift()?.() ?? stub.driver,
      start: { kind: "new" },
      begins: "dormant",
      settings: SETTINGS,
      onEvent: (event) => received.push(event),
      now: () => 0,
      diagnose: () => {},
    })

    expect(() => {
      driver.prompt(outgoingPrompt("架空の依頼"), "request")
    }).toThrow("架空の起動の失敗")
    expect(received).toEqual([DORMANT])

    driver.prompt(outgoingPrompt("次の架空の依頼"), "request")
    expect(received).toEqual([DORMANT, AWAKENED])
  })

  it("閉じる手順の中で同期に流れるイベントも捨てる", () => {
    const received: SessionEvent[] = []
    const driver = createHibernatingDriver({
      launch: (_start, _settings, onEvent): AwakeDriver => ({
        ...createStubDriver().driver,
        close: () => {
          onEvent(SESSION_ENDED)
          return Promise.resolve()
        },
      }),
      start: { kind: "new" },
      begins: "awake",
      settings: SETTINGS,
      onEvent: (event) => received.push(event),
      now: () => 0,
      diagnose: () => {},
    })

    driver.hibernate({})

    expect(received).toEqual([DORMANT])
  })

  it("起こしている途中に中の駆動が同期で流したイベントは流す", () => {
    const received: SessionEvent[] = []
    createHibernatingDriver({
      launch: (_start, settings, onEvent) => {
        onEvent({ kind: "effort-changed", effort: settings.effort })
        return createStubDriver().driver
      },
      start: { kind: "new" },
      begins: "awake",
      settings: SETTINGS,
      onEvent: (event) => received.push(event),
      now: () => 0,
      diagnose: () => {},
    })

    expect(received).toEqual([{ kind: "effort-changed", effort: "high" }])
  })

  it("終わった中の駆動は休止せず、次の依頼もその駆動へ送る", () => {
    const { driver, launched, inner } = hibernating()
    inner(0).ended = true

    driver.hibernate({})
    driver.prompt(outgoingPrompt("架空の依頼"), "request")

    expect(launched).toHaveLength(1)
    expect(inner(0).calls).toEqual(["prompt:request:架空の依頼"])
  })

  it("閉じたあとは依頼が届いても起こさない", () => {
    const { driver, launched } = hibernating()
    driver.hibernate({})

    void driver.close()
    driver.prompt(outgoingPrompt("架空の依頼"), "request")

    expect(launched).toHaveLength(1)
    expect(driver.ended()).toBe(true)
  })

  it("close の約束は、休止で閉じた駆動の閉じ終わりまで解けない", async () => {
    const innerClosing = Promise.withResolvers<void>()
    const driver = createHibernatingDriver({
      launch: (): AwakeDriver => ({
        ...createStubDriver().driver,
        close: () => innerClosing.promise,
      }),
      start: { kind: "new" },
      begins: "awake",
      settings: SETTINGS,
      onEvent: () => {},
      now: () => 0,
      diagnose: () => {},
    })
    driver.hibernate({})

    const closing = driver.close()

    expect(await isPending(closing)).toBe(true)
    innerClosing.resolve()
    expect(await isPending(closing)).toBe(false)
  })

  it("起こすたびに、休止していた ms・最初の session-info までの ms・最初のモデルの出力までの ms を1行の足跡に書く", () => {
    const { driver, footprints, advance, inner } = hibernating()
    advance(1000)
    driver.hibernate({})
    advance(60_000)
    driver.prompt(outgoingPrompt("架空の依頼"), "request")
    advance(1500)
    inner(1).emit(sessionInfoEvent())
    advance(2000)
    inner(1).emit(SPEAK_CALLED)
    advance(500)
    inner(1).emit({ kind: "partial-utterance", text: "架空の本文" })

    expect(footprints).toEqual([
      {
        flow: "hibernation",
        at: 61_000,
        hibernatedMs: 60_000,
        sessionInfoMs: 1500,
        firstOutputMs: 3500,
      },
    ])
  })

  it("最初のモデルの出力が届く前に閉じたら、届いた分だけで足跡を書く", () => {
    const { driver, footprints, advance } = hibernating()
    driver.hibernate({})
    advance(5000)
    driver.prompt(outgoingPrompt("架空の依頼"), "request")
    advance(800)

    void driver.close()

    expect(footprints).toEqual([{ flow: "hibernation", at: 5000, hibernatedMs: 5000 }])
  })

  it("最初に起こした駆動は足跡を書かない", () => {
    const { footprints, inner } = hibernating()

    inner(0).emit(sessionInfoEvent())
    inner(0).emit(SPEAK_CALLED)

    expect(footprints).toEqual([])
  })
})
