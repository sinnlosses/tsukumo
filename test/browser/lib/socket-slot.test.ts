// 1本の接続の上で、概況から購読する番号を決め、付け替え、コマンドに宛先の番号を載せるところ。
// 向こう側は、本物のルータ（`createServerRouter`）に架空のセッションをつないだもの。

import { RPCHandler } from "@orpc/server/websocket"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { connectSessionSocket } from "../../../src/browser/lib/socket.ts"
import type { TaskIntakeQueue } from "../../../src/server/task-intake/core/task-intake-queue.ts"
import { PROTOCOL_VERSION, type ServerFrame } from "../../../src/shared/frame.ts"
import type {
  SessionOverview,
  SessionOverviewChange,
} from "../../../src/shared/session/session-overview.ts"
import type { SessionRestoration } from "../../../src/shared/session/session-restoration.ts"
import type { SessionSlot } from "../../../src/shared/session/session-slot.ts"
import { INITIAL_SESSION_STATE } from "../../../src/shared/session/session-state.ts"
import type { TaskIntakeState } from "../../../src/shared/task-intake/task-intake.ts"
import { SESSION_SLOT_HEADER_NAME } from "../../../src/shared/view-server/session-socket.ts"
import { createServerRouter } from "../../../src/wiring/router.ts"
import { UNUSED_SESSION_REGISTRY_COMMANDS } from "../../fixture/session-registry-command.ts"
import { checkedSessionSlot } from "../../fixture/session-slot.ts"
import { UNUSED_TASK_INTAKE } from "../../fixture/task-intake.ts"
import { type FakeWebSocket, stubWebSockets } from "../fake-web-socket.ts"

const FIRST_RECONNECT_DELAY_MS = 500
const ONE = checkedSessionSlot(1)
const TWO = checkedSessionSlot(2)
const THREE = checkedSessionSlot(3)

const HELLO: ServerFrame = {
  type: "hello",
  protocolVersion: PROTOCOL_VERSION,
  state: INITIAL_SESSION_STATE,
}

function speech(text: string): ServerFrame {
  return {
    type: "events",
    events: [{ at: 0, event: { kind: "speech", text, expression: "default" } }],
  }
}

function overview(slot: SessionSlot): SessionOverview {
  return {
    slot,
    status: "none",
    progress: { kind: "none" },
    inquiries: [],
    cwd: "/架空",
    lanes: [],
    claude: "running",
  }
}

function all(...slots: readonly SessionSlot[]): SessionOverviewChange {
  return { kind: "all", overviews: slots.map(overview), restorations: [] }
}

/** 戻し終えた番号と、まだ戻していない番号（`failed` なら戻せなかった番号）の全件。 */
function whileRestoring(
  restored: readonly SessionSlot[],
  slot: SessionSlot,
  state: SessionRestoration["state"],
): SessionOverviewChange {
  return {
    kind: "all",
    overviews: restored.map(overview),
    restorations: [{ slot, cwd: "/架空", state }],
  }
}

const CONTEXT = {
  presentedToken: "架空",
  requestOrigin: undefined,
  startupToken: "架空",
  serverOrigin: "http://127.0.0.1:0",
}

/**
 * 架空のサーバ。購読には、`answersHello` の間だけその場で `hello` を返す。
 * コマンドは受けたことにして、載っていた番号だけを残す。
 */
function startServer(
  first: SessionOverviewChange,
  options: { readonly knowsOverviews: boolean; readonly taskIntake?: TaskIntakeQueue },
) {
  /** 購読の足し引き（番号の無い購読は 0）。 */
  const log: string[] = []
  const commandSlots: unknown[] = []
  const frameSenders = new Map<number, (frame: ServerFrame) => void>()
  const overviewSenders = new Set<(change: SessionOverviewChange) => void>()
  const server = { answersHello: true, first }
  const handler = new RPCHandler(
    createServerRouter({
      subscriptionOf: (slot) => (send) => {
        const key = slot ?? 0
        log.push(`+${String(key)}`)
        frameSenders.set(key, send)
        if (server.answersHello) {
          send(HELLO)
        }
        return () => {
          log.push(`-${String(key)}`)
        }
      },
      subscribeOverviews: (send) => {
        if (!options.knowsOverviews) {
          throw new Error("概況の口を知らない版")
        }
        overviewSenders.add(send)
        send(server.first)
        return () => {
          overviewSenders.delete(send)
        }
      },
      sessionRegistry: UNUSED_SESSION_REGISTRY_COMMANDS,
      taskIntake: options.taskIntake ?? UNUSED_TASK_INTAKE,
    }),
    {
      interceptors: [
        async ({ next, request }) => {
          const received = await next()
          if (received.matched) {
            return received
          }
          commandSlots.push(request.headers[SESSION_SLOT_HEADER_NAME])
          return { matched: true, response: { status: 200, headers: {}, body: undefined } }
        },
      ],
    },
  )
  // 受け口は接続を参照で見分けるので、1本につき1つだけ作る。
  const peers = new WeakMap<FakeWebSocket, Parameters<typeof handler.message>[0]>()
  const sockets = stubWebSockets((socket, data) => {
    const peer = peers.get(socket) ?? {
      addEventListener: () => {},
      send: (response) => {
        socket.deliver(String(response))
      },
    }
    peers.set(socket, peer)
    void handler.message(peer, data, { context: CONTEXT })
  })
  return {
    log,
    commandSlots,
    sockets,
    /** 番号の件の購読へフレームを1つ流す（外された購読へも流せる）。 */
    push: (slot: SessionSlot, frame: ServerFrame) => {
      frameSenders.get(slot)?.(frame)
    },
    changeOverview: (change: SessionOverviewChange) => {
      for (const send of overviewSenders) {
        send(change)
      }
    },
    /** 次からの購読に `hello` を返すか・概況の最初の値を差し替える。 */
    configure: (next: Partial<typeof server>) => {
      Object.assign(server, next)
    },
  }
}

function connect(server: ReturnType<typeof startServer>) {
  const shown: unknown[] = []
  const overviewSlots: (readonly SessionSlot[])[] = []
  const statuses: string[] = []
  const intakes: TaskIntakeState[] = []
  const socket = connectSessionSocket("/ws", {
    onTaskIntake: (state) => {
      intakes.push(state)
    },
    onFrame: (frame) => {
      if (frame.type === "events") {
        shown.push(...frame.events.map(({ event }) => (event.kind === "speech" ? event.text : "")))
      }
    },
    onRestorations: () => {},
    onOverviews: (overviews) => {
      overviewSlots.push(overviews.map(({ slot }) => slot))
    },
    onSlotShown: (slot) => {
      shown.push(slot)
    },
    onStatusChange: (status) => {
      statuses.push(status)
    },
    confirmRefused: () => Promise.resolve(false),
  })
  server.sockets.at(-1)?.open()
  return { ...socket, shown, overviewSlots, statuses, intakes }
}

/** 手続きの往復が終わるまで進める（繋ぎ直しの待ちより短い）。 */
async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(10)
}

function sendCommand(page: ReturnType<typeof connect>, slot?: SessionSlot): Promise<unknown> {
  return page.commandLink.call(["host", "openFile"], { path: "架空" }, { context: { slot } })
}

const unhandled: unknown[] = []
const recordUnhandled = (reason: unknown): void => {
  unhandled.push(reason)
}

beforeEach(() => {
  vi.useFakeTimers()
  unhandled.length = 0
  process.on("unhandledRejection", recordUnhandled)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  process.off("unhandledRejection", recordUnhandled)
})

describe("connectSessionSocket の受付の購読", () => {
  it("接続ごとに1回だけ購読し、届いた状態を渡す", async () => {
    const intake: TaskIntakeState = { startedAt: 1, workplaces: [], requests: [] }
    let subscribed = 0
    const server = startServer(all(ONE), {
      knowsOverviews: true,
      taskIntake: {
        ...UNUSED_TASK_INTAKE,
        subscribe: (send) => {
          subscribed += 1
          send(intake)
          return () => {}
        },
      },
    })
    const page = connect(server)
    await settle()

    expect(page.intakes).toEqual([intake])
    expect(subscribed).toBe(1)
  })

  it("購読に失敗しても、接続を打ち切らない", async () => {
    const server = startServer(all(ONE), { knowsOverviews: true })
    const page = connect(server)
    await settle()

    expect(page.statuses).toEqual(["connecting", "open"])
    expect(server.sockets).toHaveLength(1)
  })
})

describe("connectSessionSocket の購読する番号", () => {
  it("最初の全件のあとで、並びの先頭の番号を購読する", async () => {
    const server = startServer(all(TWO, ONE), { knowsOverviews: true })
    const page = connect(server)
    await settle()

    expect(server.log).toEqual(["+2"])
    expect(page.overviewSlots).toEqual([[2, 1]])
    expect(page.shown).toEqual([2])
    page.close()
  })

  it("購読を替えると古い購読を中断し、遅れて届いた古い出来事を渡さない", async () => {
    const server = startServer(all(ONE, TWO), { knowsOverviews: true })
    const page = connect(server)
    await settle()

    server.push(ONE, speech("替える前"))
    await settle()
    // 届いた出来事を渡し終える前に替える。
    server.sockets[0]?.addEventListener("message", () => {
      page.selectSlot(TWO)
    })
    server.push(ONE, speech("替えたあとに渡る"))
    await settle()
    server.push(TWO, speech("新しい件"))
    await settle()

    expect(server.log.toSorted()).toEqual(["+1", "+2", "-1"])
    expect(page.shown).toEqual([1, "替える前", 2, "新しい件"])
    expect(page.statuses).toEqual(["connecting", "open"])
    page.close()
  })

  it("繋ぎ直しても、残っていれば同じ番号を購読する", async () => {
    const server = startServer(all(ONE, TWO), { knowsOverviews: true })
    const page = connect(server)
    await settle()
    page.selectSlot(TWO)
    await settle()

    server.sockets[0]?.finishClosing()
    await vi.advanceTimersByTimeAsync(FIRST_RECONNECT_DELAY_MS)
    server.sockets[1]?.open()
    await settle()

    expect(server.log.at(-1)).toBe("+2")
    page.close()
  })

  it("繋ぎ直した先で選んでいた番号が戻す途中なら、先頭へ移らずに待ち、戻ったら同じ番号を購読する", async () => {
    const server = startServer(all(ONE, TWO), { knowsOverviews: true })
    const page = connect(server)
    await settle()
    page.selectSlot(TWO)
    await settle()
    server.log.length = 0

    server.configure({ first: whileRestoring([ONE], TWO, { kind: "restoring" }) })
    server.sockets[0]?.finishClosing()
    await vi.advanceTimersByTimeAsync(FIRST_RECONNECT_DELAY_MS)
    server.sockets[1]?.open()
    await settle()
    expect(server.log.filter((entry) => entry.startsWith("+"))).toEqual([])

    server.changeOverview(all(ONE, TWO))
    await settle()

    expect(server.log.filter((entry) => entry.startsWith("+"))).toEqual(["+2"])
    page.close()
  })

  it("選んでいた番号が戻せなかったら、先頭の件へ移る", async () => {
    const server = startServer(whileRestoring([ONE], TWO, { kind: "restoring" }), {
      knowsOverviews: true,
    })
    const page = connect(server)
    page.selectSlot(TWO)
    await settle()
    expect(page.shown).toEqual([])

    server.changeOverview(whileRestoring([ONE], TWO, { kind: "failed", reason: "occupied" }))
    await settle()

    expect(page.shown).toEqual([1])
    page.close()
  })

  it("購読中の番号が外れたら、接続を閉じずに先頭へ移り、同じ番号が加え直されても戻らない", async () => {
    const server = startServer(all(ONE, TWO), { knowsOverviews: true })
    const page = connect(server)
    await settle()
    page.selectSlot(TWO)
    await settle()

    server.changeOverview({ kind: "removed", slot: TWO })
    await settle()
    server.changeOverview(all(ONE, TWO))
    await settle()

    expect(page.shown).toEqual([1, 2, 1])
    expect(server.sockets).toHaveLength(1)
    page.close()
  })

  it("サーバが件を選ぶと、接続を閉じずにその件へ替わり、並びの概況は変わらない", async () => {
    const server = startServer(all(ONE, TWO), { knowsOverviews: true })
    const page = connect(server)
    await settle()

    server.changeOverview({ kind: "selected", slot: TWO })
    await settle()

    expect(page.shown).toEqual([1, 2])
    expect(page.overviewSlots).toEqual([[1, 2]])
    expect(page.statuses).toEqual(["connecting", "open"])
    page.close()
  })

  it("0件になったら購読をやめ、次の1件が加わるとその件を購読する", async () => {
    const server = startServer(all(ONE), { knowsOverviews: true })
    const page = connect(server)
    await settle()

    server.changeOverview({ kind: "removed", slot: ONE })
    await settle()
    expect(server.log).toEqual(["+1", "-1"])

    server.changeOverview(all(THREE))
    await settle()
    expect(page.shown).toEqual([1, 3])
    expect(page.statuses).toEqual(["connecting", "open"])
    page.close()
  })

  it("概況の口を知らない版のサーバには、番号なしで1回購読し、接続を閉じない", async () => {
    const server = startServer(all(), { knowsOverviews: false })
    const page = connect(server)
    await settle()

    expect(server.log).toEqual(["+0"])
    expect(page.statuses).toEqual(["connecting", "open"])
    page.close()
  })

  it("接続が閉じる途中で替えても、未処理の例外を出さず、繋ぎ直したあとに替えた番号を購読する", async () => {
    const server = startServer(all(ONE, TWO), { knowsOverviews: true })
    const page = connect(server)
    await settle()

    server.sockets[0]?.close()
    page.selectSlot(TWO)
    await settle()
    server.sockets[0]?.finishClosing()
    await vi.advanceTimersByTimeAsync(FIRST_RECONNECT_DELAY_MS)
    server.sockets[1]?.open()
    await settle()

    expect(server.log.at(-1)).toBe("+2")
    expect(unhandled).toEqual([])
    page.close()
  })
})

describe("connectSessionSocket のコマンドの宛先", () => {
  it("番号を渡せばその番号を、渡さなければ描いている番号を載せる", async () => {
    const server = startServer(all(ONE, TWO), { knowsOverviews: true })
    const page = connect(server)
    await settle()

    await sendCommand(page)
    await sendCommand(page, TWO)

    expect(server.commandSlots).toEqual(["1", "2"])
    page.close()
  })

  it("付け替えてから新しい hello が届くまでは、前の番号を載せる", async () => {
    const server = startServer(all(ONE, TWO), { knowsOverviews: true })
    const page = connect(server)
    await settle()

    server.configure({ answersHello: false })
    page.selectSlot(TWO)
    await settle()
    await sendCommand(page)
    server.push(TWO, HELLO)
    await settle()
    await sendCommand(page)

    expect(server.commandSlots).toEqual(["1", "2"])
    page.close()
  })

  it("最初の hello が届くまでは、購読を始めた番号を載せる", async () => {
    const server = startServer(all(TWO), { knowsOverviews: true })
    server.configure({ answersHello: false })
    const page = connect(server)
    await settle()

    await sendCommand(page)

    expect(server.commandSlots).toEqual(["2"])
    page.close()
  })
})
