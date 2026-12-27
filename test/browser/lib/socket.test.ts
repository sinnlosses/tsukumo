// 送れないときは、送り口が成功を装わず reject する。
// 閉じる途中・繋ぎ中の接続（`OPEN` でない）へ送った手続きを、呼び出し側が成功と取り違えない。
//
// サーバが閉じを知らせずに黙ったら、close イベントを待たずに切れた扱いへ移って繋ぎ直す。

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { type ConnectionStatus, connectSessionSocket } from "../../../src/browser/lib/socket.ts"
import { FakeWebSocket, stubWebSockets } from "../fake-web-socket.ts"

/** 黙ったサーバを、開いてから切れた扱いにするまで（受信の無い確認が2回続いた次の確認）。 */
const SILENCE_TO_CLOSED_MS = 9000
/** 切れた扱いにしてから最初の繋ぎ直しまで。 */
const FIRST_RECONNECT_DELAY_MS = 500
/** 繋ぎ直しの間隔が最大まで伸びたあとの幅より長い待ち。この間に繋ぎ直しが無ければ、繋ぎ直しをやめている。 */
const RECONNECT_GIVE_UP_MS = 20000

const pingRequestSchema = z.object({
  i: z.unknown(),
  p: z.object({ u: z.literal("/frame/ping") }),
})

/** 何が届いても応答しないサーバ。 */
function staySilent(): void {}

/** 生存確認にだけ応答するサーバ。 */
function answerPing(socket: FakeWebSocket, data: string): void {
  const ping = pingRequestSchema.safeParse(JSON.parse(data))
  if (ping.success) {
    socket.deliver(JSON.stringify({ i: ping.data.i, p: {} }))
  }
}

const IDLE_HANDLERS = {
  onFrame: () => {},
  onRestorations: () => {},
  onOverviews: () => {},
  onTaskIntake: () => {},
  onSlotShown: () => {},
  onStatusChange: () => {},
  confirmRefused: () => Promise.resolve(false),
} satisfies Parameters<typeof connectSessionSocket>[1]

function connectRecordingStatuses(
  confirmRefused: () => Promise<boolean> = IDLE_HANDLERS.confirmRefused,
): {
  readonly statuses: readonly ConnectionStatus[]
  readonly close: () => void
} {
  const statuses: ConnectionStatus[] = []
  const socket = connectSessionSocket("/ws", {
    ...IDLE_HANDLERS,
    onStatusChange: (status) => {
      statuses.push(status)
    },
    confirmRefused,
  })
  return { statuses, close: socket.close }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("connectSessionSocket の commandLink", () => {
  it("接続が OPEN でない間は、手続きを送らず reject する", async () => {
    stubWebSockets(staySilent)
    const socket = connectSessionSocket("/ws", IDLE_HANDLERS)

    await expect(
      socket.commandLink.call(["characterPack", "create"], {}, { context: {} }),
    ).rejects.toThrow("サーバに繋がっていない")

    socket.close()
  })
})

describe("connectSessionSocket の生存確認", () => {
  it("開いたあと何も届かないと、close イベントを待たずに切れた扱いへ移って繋ぎ直す", async () => {
    const sockets = stubWebSockets(staySilent)
    const connection = connectRecordingStatuses()
    sockets[0]?.open()

    await vi.advanceTimersByTimeAsync(6000)
    expect(connection.statuses.at(-1)).toBe("open")

    await vi.advanceTimersByTimeAsync(SILENCE_TO_CLOSED_MS - 6000)
    expect(connection.statuses.at(-1)).toBe("closed")
    expect(sockets[0]?.readyState).toBe(FakeWebSocket.CLOSING)

    await vi.advanceTimersByTimeAsync(FIRST_RECONNECT_DELAY_MS)
    expect(sockets).toHaveLength(2)

    connection.close()
  })

  it("打ち切った接続で応答を待っている手続きは、close イベントを待たずに打ち切りの時点で reject する", async () => {
    const sockets = stubWebSockets(staySilent)
    const socket = connectSessionSocket("/ws", IDLE_HANDLERS)
    sockets[0]?.open()
    let outcome = "pending"
    void socket.commandLink
      .call(["session", "prompt"], { text: "架空の依頼" }, { context: {} })
      .then(
        () => {
          outcome = "resolved"
        },
        () => {
          outcome = "rejected"
        },
      )

    await vi.advanceTimersByTimeAsync(SILENCE_TO_CLOSED_MS - 1)
    expect(outcome).toBe("pending")

    await vi.advanceTimersByTimeAsync(1)
    expect(outcome).toBe("rejected")
    expect(sockets[0]?.readyState).toBe(FakeWebSocket.CLOSING)

    socket.close()
  })

  it("確認に応答が返るあいだは、何回確認しても切れた扱いにしない", async () => {
    const sockets = stubWebSockets(answerPing)
    const connection = connectRecordingStatuses()
    sockets[0]?.open()

    await vi.advanceTimersByTimeAsync(SILENCE_TO_CLOSED_MS * 4)

    expect(connection.statuses).toEqual(["connecting", "open"])
    expect(sockets).toHaveLength(1)

    connection.close()
  })

  it("打ち切った接続の close イベントが後から届いても、繋ぎ直した接続を切れた扱いに戻さない", async () => {
    const sockets = stubWebSockets(staySilent)
    const connection = connectRecordingStatuses()
    sockets[0]?.open()
    await vi.advanceTimersByTimeAsync(SILENCE_TO_CLOSED_MS + FIRST_RECONNECT_DELAY_MS)
    sockets[1]?.open()

    sockets[0]?.finishClosing()
    await vi.advanceTimersByTimeAsync(FIRST_RECONNECT_DELAY_MS * 4)

    expect(connection.statuses).toEqual(["connecting", "open", "closed", "connecting", "open"])
    expect(sockets).toHaveLength(2)

    connection.close()
  })
})

describe("connectSessionSocket の断られた接続", () => {
  it("一度も開かずに閉じ、サーバが断ったと確かめたら、繋ぎ直さずに断られた状態へ移る", async () => {
    const sockets = stubWebSockets(staySilent)
    const connection = connectRecordingStatuses(() => Promise.resolve(true))

    sockets[0]?.finishClosing()
    await vi.advanceTimersByTimeAsync(RECONNECT_GIVE_UP_MS)

    expect(connection.statuses).toEqual(["connecting", "closed", "refused"])
    expect(sockets).toHaveLength(1)

    connection.close()
  })

  it("一度も開かずに閉じても、断られたと確かめられなければ繋ぎ直す", async () => {
    const sockets = stubWebSockets(staySilent)
    const connection = connectRecordingStatuses()

    sockets[0]?.finishClosing()
    await vi.advanceTimersByTimeAsync(FIRST_RECONNECT_DELAY_MS)

    expect(sockets).toHaveLength(2)

    connection.close()
  })

  it("一度開いた接続が切れたら、照合を確かめずに繋ぎ直す", async () => {
    const sockets = stubWebSockets(staySilent)
    let confirmed = 0
    const connection = connectRecordingStatuses(() => {
      confirmed += 1
      return Promise.resolve(true)
    })
    sockets[0]?.open()

    sockets[0]?.finishClosing()
    await vi.advanceTimersByTimeAsync(FIRST_RECONNECT_DELAY_MS)

    expect(confirmed).toBe(0)
    expect(sockets).toHaveLength(2)

    connection.close()
  })
})
