import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { SessionDriver } from "../../../../src/server/session-driver/core/session-driver.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { createStubDriver, type StubDriver } from "../../../fixture/session-driver.ts"
import { requestEvent, sessionInfoEvent } from "../../../fixture/session-event.ts"
import { createSessionManager } from "../../../fixture/session-manager.ts"
import { permissionPending } from "../../../fixture/work-strip.ts"

const AFTER_MS = 60_000

const COMPLETED: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }

const IDLE_AFTER_A_TURN: readonly SessionEvent[] = [
  sessionInfoEvent({ model: "claude-opus-4-1", permissionMode: "default" }),
  { kind: "effort-changed", effort: "high" },
  requestEvent(),
  COMPLETED,
]

describe("代の休止の目覚まし", () => {
  let clock = 0

  beforeEach(() => {
    clock = 0
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function advance(ms: number): void {
    clock += ms
    vi.advanceTimersByTime(ms)
  }

  function hibernateCalls(stub: StubDriver): readonly string[] {
    return stub.calls.filter((call) => call.startsWith("hibernate"))
  }

  /** 代役の駆動で管理を起こす。`driver` を渡すと、起き上がるのはその約束が解けたとき。 */
  function start(
    options: { readonly hibernateAfterMs?: number; readonly driver?: Promise<SessionDriver> } = {},
  ): { readonly stub: StubDriver; readonly manager: ReturnType<typeof createSessionManager> } {
    const stub = createStubDriver()
    const manager = createSessionManager({
      launchSession: (onEvent, onRestoredEvents) => {
        stub.attach(onEvent)
        stub.attachRestored(onRestoredEvents)
        return options.driver ?? Promise.resolve(stub.driver)
      },
      now: () => clock,
      ...(options.hibernateAfterMs === undefined
        ? {}
        : { hibernateAfterMs: options.hibernateAfterMs }),
    })
    return { stub, manager }
  }

  it("止めない場合に当たらない状態が休止までの時間続くと、運ぶ実行設定つきで駆動を休止する", async () => {
    const { stub } = start({ hibernateAfterMs: AFTER_MS })
    await Promise.resolve()

    for (const event of IDLE_AFTER_A_TURN) {
      stub.emit(event)
    }
    advance(AFTER_MS - 1)
    expect(hibernateCalls(stub)).toEqual([])
    advance(1)

    expect(hibernateCalls(stub)).toEqual(["hibernate:claude-opus-4-1:high:default"])
  })

  it("ターンの進行中は、休止までの時間が過ぎても休止しない", async () => {
    const { stub } = start({ hibernateAfterMs: AFTER_MS })
    await Promise.resolve()

    stub.emit(requestEvent())
    advance(AFTER_MS * 3)

    expect(hibernateCalls(stub)).toEqual([])
  })

  it("駆動が起き上がる前に時間が来ても休止しない", async () => {
    const { promise, resolve } = Promise.withResolvers<SessionDriver>()
    const { stub } = start({ hibernateAfterMs: AFTER_MS, driver: promise })

    for (const event of IDLE_AFTER_A_TURN) {
      stub.emit(event)
    }
    advance(AFTER_MS)
    resolve(stub.driver)
    await Promise.resolve()

    expect(hibernateCalls(stub)).toEqual([])
  })

  it("休止までの時間が無ければ休止しない", async () => {
    const { stub } = start()
    await Promise.resolve()

    for (const event of IDLE_AFTER_A_TURN) {
      stub.emit(event)
    }
    advance(AFTER_MS * 60)

    expect(hibernateCalls(stub)).toEqual([])
  })

  it("手すきの件は、手すきになった時刻を持って休止できると答え、呼ばれたら時間を待たずに休止する", async () => {
    const { stub, manager } = start({ hibernateAfterMs: AFTER_MS })
    await Promise.resolve()
    stub.emit(requestEvent())
    advance(1000)
    stub.emit(COMPLETED)
    advance(500)

    expect(manager.hibernationStanding()).toEqual({ kind: "idle", since: 1000 })
    manager.hibernate()
    expect(hibernateCalls(stub)).toHaveLength(1)
  })

  it.each<readonly [string, readonly SessionEvent[]]>([
    ["ターンの進行中", [requestEvent()]],
    ["答え待ち", [requestEvent(), COMPLETED, permissionPending("toolu_ask")]],
    [
      "知らない許可モード",
      [sessionInfoEvent({ permissionMode: { kind: "unknown", raw: "架空のモード" } })],
    ],
  ])("%sの件は、子があるのに休止できないと答え、呼ばれても休止しない", async (_name, events) => {
    const { stub, manager } = start({ hibernateAfterMs: AFTER_MS })
    await Promise.resolve()
    for (const event of events) {
      stub.emit(event)
    }

    expect(manager.hibernationStanding()).toEqual({ kind: "held" })
    manager.hibernate()
    expect(hibernateCalls(stub)).toEqual([])
  })

  it("起動中の件は、子があるのに休止できないと答え、呼ばれても休止しない", () => {
    const { stub, manager } = start({
      hibernateAfterMs: AFTER_MS,
      driver: new Promise<SessionDriver>(() => {}),
    })
    stub.emit(COMPLETED)

    expect(manager.hibernationStanding()).toEqual({ kind: "held" })
    manager.hibernate()
    expect(hibernateCalls(stub)).toEqual([])
  })

  it.each<readonly [string, SessionEvent]>([
    ["休止した", { kind: "driver-dormancy-changed", dormant: true }],
    ["終わった", { kind: "session-ended", reason: "架空の終わり" }],
  ])("%s件は、子が無いと答える", async (_name, event) => {
    const { stub, manager } = start({ hibernateAfterMs: AFTER_MS })
    await Promise.resolve()
    stub.emit(event)

    expect(manager.hibernationStanding()).toEqual({ kind: "absent" })
  })
})
