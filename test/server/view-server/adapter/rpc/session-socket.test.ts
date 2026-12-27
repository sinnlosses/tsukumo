import { createServer, request as httpRequest, type IncomingMessage, type Server } from "node:http"
import type { Duplex } from "node:stream"

import { createORPCClient, ORPCError } from "@orpc/client"
import { RPCLink } from "@orpc/client/websocket"
import type { ContractRouterClient } from "@orpc/contract"
import { afterEach, describe, expect, it } from "vitest"
import WebSocket from "ws"

import {
  createPendingAnswerQueue,
  type PendingAnswerQueue,
} from "../../../../../src/server/session-driver/core/pending-answer.ts"
import {
  createSessionRegistry,
  type SessionRegistry,
} from "../../../../../src/server/session/core/session-registry.ts"
import { endpointAt } from "../../../../../src/server/view-server/adapter/rpc/session-endpoint.ts"
import {
  attachSessionSocket,
  createCommandHandler,
  type SessionCommandEndpoint,
  type SessionSocket,
} from "../../../../../src/server/view-server/adapter/rpc/session-socket.ts"
import { createStartupToken } from "../../../../../src/server/view-server/adapter/server.ts"
import type { CommandRefusalReason } from "../../../../../src/shared/command.ts"
import { SOCKET_MESSAGE_LIMIT } from "../../../../../src/shared/contract/session.ts"
import { FRAME_ERROR_REASON } from "../../../../../src/shared/frame-error-reason.ts"
import { PROTOCOL_VERSION, type ServerFrame } from "../../../../../src/shared/frame.ts"
import type {
  commandContract,
  CommandDestination,
  serverContract,
} from "../../../../../src/shared/rpc.ts"
import type { SessionSlot } from "../../../../../src/shared/session/session-slot.ts"
import {
  SESSION_SOCKET_PATH,
  slotHeaders,
} from "../../../../../src/shared/view-server/session-socket.ts"
import { createCommandRouter, createServerRouter } from "../../../../../src/wiring/router.ts"
import {
  createFakeSession,
  createRecordingPorts,
  NO_DIARY_WRITER,
} from "../../../../fixture/command-router.ts"
import { createStubDriver } from "../../../../fixture/session-driver.ts"
import { UNUSED_SESSION_REGISTRY_COMMANDS } from "../../../../fixture/session-registry-command.ts"
import { UNUSED_TASK_INTAKE } from "../../../../fixture/task-intake.ts"

// 会話は流さない（フレームの中身は初期状態と架空のセリフだけ）。
const TOKEN = createStartupToken()

/** ほかの持ち主が受ける upgrade の経路（この経路だけを譲る）。 */
const YIELDED_UPGRADE_PATH = "/other-socket"

/** 添え書きの要らない（選択肢が1つの）質問。 */
const CHOICE = {
  question: "架空の質問",
  header: "架空",
  multiSelect: false,
  options: [{ label: "架空の案", description: "架空の説明" }],
}

/** WebSocket の close コード「Message Too Big」。 */
const MESSAGE_TOO_BIG = 1009

let running: { readonly server: Server; readonly socket: SessionSocket } | undefined = undefined

type FakeEndpoint = SessionCommandEndpoint & {
  readonly subscribe: (send: (frame: ServerFrame) => void) => () => void
  /** 手続き `host.openFile` が受け取ったパス。 */
  readonly openedFiles: readonly string[]
  readonly pushed: (frame: ServerFrame) => void
  /** いま購読している接続の数。 */
  readonly subscriberCount: () => number
  /** 駆動が持つ答え待ちの列。 */
  readonly asks: PendingAnswerQueue
  /** 駆動が受け取った答えの宛先の答え待ち（受け付けなかったものも含む）。 */
  readonly answeredIds: readonly string[]
}

type Started = {
  readonly origin: string
  readonly registry: SessionRegistry<FakeEndpoint>
  readonly first: FakeEndpoint & { readonly slot: SessionSlot }
  readonly second: FakeEndpoint & { readonly slot: SessionSlot }
  /** `onMessageFailure` に渡った値。 */
  readonly messageFailures: readonly unknown[]
  /** `onConnectionError` に渡った値。 */
  readonly connectionErrors: readonly unknown[]
}

function createFakeEndpoint(writeResult: "written" | "rejected"): FakeEndpoint {
  const asks = createPendingAnswerQueue({
    granted: () => false,
    onChange: () => {},
    onAnswered: () => {},
  })
  const answeredIds: string[] = []
  const stub = createStubDriver()
  const { session } = createFakeSession({
    ...stub,
    driver: {
      ...stub.driver,
      answer: (id, answer) => {
        answeredIds.push(id)
        return asks.answer(id, answer)
      },
    },
  })
  const { ports, openedFiles } = createRecordingPorts(
    writeResult,
    () => Promise.resolve(undefined),
    NO_DIARY_WRITER,
  )
  const subscribers = new Set<(frame: ServerFrame) => void>()
  return {
    manager: { commandSession: session },
    commandHandler: createCommandHandler(createCommandRouter(ports)),
    subscribe: (send) => {
      subscribers.add(send)
      send({ type: "hello", protocolVersion: PROTOCOL_VERSION, state: session.state() })
      return () => {
        subscribers.delete(send)
      }
    },
    openedFiles,
    pushed: (frame) => {
      for (const send of subscribers) {
        send(frame)
      }
    },
    subscriberCount: () => subscribers.size,
    asks,
    answeredIds,
  }
}

/** 番号 1・2 の2件を並べて起こす。 */
async function start(writeResult: "written" | "rejected" = "written"): Promise<Started> {
  const server = createServer((_request, response) => {
    response.writeHead(404)
    response.end()
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  const port = address !== null && typeof address !== "string" ? address.port : 0
  const origin = `http://127.0.0.1:${String(port)}`

  const registry = createSessionRegistry<FakeEndpoint>()
  const first = await registry.add(() => Promise.resolve(createFakeEndpoint(writeResult)))
  const second = await registry.add(() => Promise.resolve(createFakeEndpoint(writeResult)))
  const messageFailures: unknown[] = []
  const connectionErrors: unknown[] = []
  const socket = attachSessionSocket({
    httpServer: server,
    token: TOKEN,
    origin,
    onMessageFailure: (error) => messageFailures.push(error),
    onConnectionError: (error) => connectionErrors.push(error),
    serverRouter: createServerRouter({
      subscriptionOf: (slot) => endpointAt(registry, slot)?.subscribe,
      subscribeOverviews: (send) => {
        send({ kind: "all", overviews: [], restorations: [] })
        return () => {}
      },
      sessionRegistry: UNUSED_SESSION_REGISTRY_COMMANDS,
      taskIntake: UNUSED_TASK_INTAKE,
    }),
    sessions: registry,
    yieldsUpgrade: (request) => request.url === YIELDED_UPGRADE_PATH,
  })

  running = { server, socket }
  return {
    origin,
    registry,
    first: { ...first.entry, slot: first.slot },
    second: { ...second.entry, slot: second.slot },
    messageFailures,
    connectionErrors,
  }
}

afterEach(async () => {
  const current = running
  running = undefined
  if (current === undefined) {
    return
  }
  current.socket.close()
  await new Promise<void>((resolve) => {
    current.server.closeAllConnections()
    current.server.close(() => resolve())
  })
})

function socketUrl(origin: string, token?: string): string {
  const base = origin.replace("http://", "ws://")
  return token === undefined
    ? `${base}${SESSION_SOCKET_PATH}`
    : `${base}${SESSION_SOCKET_PATH}?t=${token}`
}

/** 接続する。拒否されたら reject する。 */
function connect(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const client = new WebSocket(url)
    client.on("open", () => resolve(client))
    client.on("error", (error) => reject(error))
  })
}

/**
 * upgrade の要求だけを生で投げ、返ってきた状態コードを読む（101 = 通した、403 = 弾いた）。
 * WebSocket のクライアント実装に依らず「弾いたこと」を確かめるためにここだけ生で書く。
 */
function upgradeStatus(origin: string, path: string, headers: Readonly<Record<string, string>>) {
  return new Promise<number>((resolve, reject) => {
    const target = new URL(path, origin)
    const client = httpRequest({
      hostname: target.hostname,
      port: target.port,
      path: `${target.pathname}${target.search}`,
      headers: {
        connection: "Upgrade",
        upgrade: "websocket",
        "sec-websocket-version": "13",
        "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
        ...headers,
      },
    })
    client.on("response", (response) => {
      response.resume()
      resolve(response.statusCode ?? 0)
    })
    client.on("upgrade", (_response, socket) => {
      socket.destroy()
      resolve(101)
    })
    client.on("error", reject)
    client.end()
  })
}

type SocketClient = ContractRouterClient<
  typeof commandContract & typeof serverContract,
  CommandDestination
>

/** 接続の上に `/ws` の手続きの client を作る（ブラウザの `connectSessionSocket` と同じく、接続をそのまま `RPCLink` へ渡す）。 */
function clientOver(client: WebSocket): SocketClient {
  return createORPCClient(
    new RPCLink<CommandDestination>({
      websocket: client,
      headers: ({ context }) => slotHeaders(context.slot),
    }),
  )
}

/**
 * 手続きが断られたときのエラーの要点（断られなければ undefined）。契約に書いたエラー
 * （`defined: true`・409）として届くことまで見る。
 */
async function refusalOf(call: Promise<unknown>): Promise<unknown> {
  try {
    await call
    return undefined
  } catch (error) {
    return error instanceof ORPCError
      ? { code: error.code, status: error.status, defined: error.defined, data: error.data }
      : error
  }
}

/** 契約の `REFUSED` として届いたときの要点。 */
function REFUSED(reason: CommandRefusalReason) {
  return { code: "REFUSED", status: 409, defined: true, data: { reason } }
}

/** 購読して、フレームを1つずつ取り出す口を返す。 */
async function subscribeOver(
  client: WebSocket,
  slot?: SessionSlot,
): Promise<AsyncIterator<ServerFrame>> {
  const { frame } = clientOver(client)
  const frames = await (slot === undefined ? frame.subscribe() : frame.subscribe({ slot }))
  return frames[Symbol.asyncIterator]()
}

async function nextFrame(frames: AsyncIterator<ServerFrame>): Promise<ServerFrame | undefined> {
  const result = await frames.next()
  return result.done === true ? undefined : result.value
}

function speechFrame(text: string, at = 1_000): ServerFrame {
  return {
    type: "events",
    events: [{ at, event: { kind: "speech", text, expression: "default" } }],
  }
}

/** 条件が成り立つまで待つ（接続が切れたあとの後始末はサーバの側で非同期に走る）。 */
async function eventually(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 50 && !condition(); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

describe("attachSessionSocket", () => {
  it("トークンが無い・違う接続は 403 で弾く", async () => {
    const started = await start()

    expect(await upgradeStatus(started.origin, SESSION_SOCKET_PATH, {})).toBe(403)
    expect(await upgradeStatus(started.origin, `${SESSION_SOCKET_PATH}?t=ちがう`, {})).toBe(403)
  })

  it("ほかの持ち主が受ける upgrade には触らない", async () => {
    const started = await start()
    running?.server.on("upgrade", (request: IncomingMessage, socket: Duplex) => {
      if (request.url === YIELDED_UPGRADE_PATH) {
        socket.end("HTTP/1.1 418 I'm a teapot\r\nConnection: close\r\n\r\n")
      }
    })

    expect(await upgradeStatus(started.origin, YIELDED_UPGRADE_PATH, {})).toBe(418)
  })

  it("Origin が自分と違う接続は 403 で弾く（Origin が無ければ通す）", async () => {
    const started = await start()
    const path = `${SESSION_SOCKET_PATH}?t=${TOKEN}`

    expect(await upgradeStatus(started.origin, path, { origin: "http://example.invalid" })).toBe(
      403,
    )
    expect(await upgradeStatus(started.origin, path, { origin: started.origin })).toBe(101)
    expect(await upgradeStatus(started.origin, path, {})).toBe(101)
  })

  it("番号を欠いた購読には、並びの先頭の件の hello が最初に届く", async () => {
    const { origin, first, second } = await start()
    const client = await connect(socketUrl(origin, TOKEN))

    const frame = await nextFrame(await subscribeOver(client))

    expect(frame).toEqual({
      type: "hello",
      protocolVersion: PROTOCOL_VERSION,
      state: first.manager.commandSession.state(),
    })
    expect(first.subscriberCount()).toBe(1)
    expect(second.subscriberCount()).toBe(0)
    client.close()
  })

  it("購読した番号の件の出来事だけが流れる", async () => {
    const { origin, first, second } = await start()
    const client = await connect(socketUrl(origin, TOKEN))
    const frames = await subscribeOver(client, second.slot)
    expect((await nextFrame(frames))?.type).toBe("hello")

    first.pushed(speechFrame("番号1の架空のセリフ"))
    second.pushed(speechFrame("番号2の架空のセリフ"))

    expect(await nextFrame(frames)).toEqual(speechFrame("番号2の架空のセリフ"))
    client.close()
  })

  it("コマンドは、ヘッダの番号が指す件にだけ届く", async () => {
    const { origin, first, second } = await start()
    const client = await connect(socketUrl(origin, TOKEN))

    await clientOver(client).host.openFile(
      { path: "src/架空.ts" },
      { context: { slot: second.slot } },
    )

    expect(first.openedFiles).toEqual([])
    expect(second.openedFiles).toEqual(["src/架空.ts"])
    client.close()
  })

  it("指す件の無い番号の購読とコマンドは、定型文の理由で断る", async () => {
    const { origin, registry, first, second } = await start()
    const client = await connect(socketUrl(origin, TOKEN))
    registry.remove(second.slot)

    const vacant = REFUSED(FRAME_ERROR_REASON.sessionSlotVacant)
    expect(await refusalOf(subscribeOver(client, second.slot))).toEqual(vacant)
    expect(
      await refusalOf(
        clientOver(client).host.openFile({ path: "a" }, { context: { slot: second.slot } }),
      ),
    ).toEqual(vacant)

    registry.remove(first.slot)
    expect(await refusalOf(subscribeOver(client))).toEqual(vacant)
    client.close()
  })

  it("番号の無いコマンドは、どの件にも届けずに断る", async () => {
    const { origin, first, second } = await start()
    const client = await connect(socketUrl(origin, TOKEN))

    expect(await refusalOf(clientOver(client).host.openFile({ path: "a" }))).toEqual(
      REFUSED(FRAME_ERROR_REASON.sessionSlotVacant),
    )
    expect([...first.openedFiles, ...second.openedFiles]).toEqual([])
    client.close()
  })

  it("受け付けられなかった手続きには、定型文の理由を添えたエラーを返す", async () => {
    const { origin, first } = await start("rejected")
    const client = await connect(socketUrl(origin, TOKEN))

    expect(
      await refusalOf(
        clientOver(client).host.openFile(
          { path: "src/架空.ts" },
          { context: { slot: first.slot } },
        ),
      ),
    ).toEqual(REFUSED(FRAME_ERROR_REASON.openFileFailed))
    client.close()
  })

  it("契約の断る条件（雑談の外の nudge）は受け手を呼ばずに断る", async () => {
    const { origin, first } = await start()
    const client = await connect(socketUrl(origin, TOKEN))

    expect(
      await refusalOf(
        clientOver(client).session.nudge(undefined, { context: { slot: first.slot } }),
      ),
    ).toEqual(REFUSED(FRAME_ERROR_REASON.nudgeOutsideChat))
    client.close()
  })

  it("読めないメッセージは捨て、接続はそのまま使える", async () => {
    const { origin, first, messageFailures } = await start()
    const client = await connect(socketUrl(origin, TOKEN))

    client.send("これは JSON ではない")
    client.send(JSON.stringify({ type: "prompt", text: "古い形の依頼" }))
    await clientOver(client).host.openFile(
      { path: "src/架空.ts" },
      { context: { slot: first.slot } },
    )

    expect(first.openedFiles).toEqual(["src/架空.ts"])
    expect(messageFailures).toEqual([])
    client.close()
  })

  it("上限を超えるメッセージを送った接続だけを閉じ、ほかの接続は使い続けられる", async () => {
    const { origin, first, connectionErrors } = await start()
    const oversized = await connect(socketUrl(origin, TOKEN))
    const other = await connect(socketUrl(origin, TOKEN))
    const closeCode = new Promise<number>((resolve) => {
      oversized.on("close", (code) => resolve(code))
    })

    oversized.send("x".repeat(SOCKET_MESSAGE_LIMIT.maxBytes + 1))

    expect(await closeCode).toBe(MESSAGE_TOO_BIG)
    await clientOver(other).host.openFile(
      { path: "src/架空.ts" },
      { context: { slot: first.slot } },
    )
    expect(first.openedFiles).toEqual(["src/架空.ts"])
    expect(connectionErrors).toHaveLength(1)
    other.close()
  })

  it("購読していない番号を宛先にした答えは、その件の答え待ちだけを解決する", async () => {
    const { origin, first, second } = await start()
    // 答え待ちの `id` が重なっていても、宛先の番号で届け先が決まる。
    const askAll = ({ asks }: FakeEndpoint) => [
      asks.ask({ id: "ask-allow", toolName: "Bash", input: { command: "架空" } }),
      asks.ask({ id: "ask-deny", toolName: "Bash", input: { command: "架空" } }),
      asks.ask({ id: "ask-choice", toolName: "AskUserQuestion", input: { questions: [CHOICE] } }),
    ]
    void Promise.all(askAll(first))
    const results = askAll(second)
    const client = await connect(socketUrl(origin, TOKEN))
    const { frame, session } = clientOver(client)
    await nextFrame((await frame.subscribe({ slot: first.slot }))[Symbol.asyncIterator]())

    const toSecond = { context: { slot: second.slot } }
    await session.answer({ id: "ask-allow", answer: { kind: "allow" } }, toSecond)
    await session.answer({ id: "ask-deny", answer: { kind: "deny" } }, toSecond)
    await session.answer(
      {
        id: "ask-choice",
        answer: { kind: "answers", answers: [{ kind: "chosen", labels: ["架空の案"] }] },
      },
      toSecond,
    )

    expect((await Promise.all(results)).map(({ behavior }) => behavior)).toEqual([
      "allow",
      "deny",
      "allow",
    ])
    expect(second.asks.list()).toEqual([])
    expect(first.answeredIds).toEqual([])
    expect(first.asks.list().map(({ id }) => id)).toEqual(["ask-allow", "ask-deny", "ask-choice"])
    client.close()
  })

  it("宛先の件で解決済みの答えは、同じ id の答え待ちが別の件に残っていても断る", async () => {
    const { origin, first, second } = await start()
    void first.asks.ask({ id: "ask-1", toolName: "Bash", input: { command: "架空" } })
    const client = await connect(socketUrl(origin, TOKEN))

    expect(
      await refusalOf(
        clientOver(client).session.answer(
          { id: "ask-1", answer: { kind: "allow" } },
          { context: { slot: second.slot } },
        ),
      ),
    ).toEqual(REFUSED(FRAME_ERROR_REASON.unresolvedAnswer))
    expect(first.answeredIds).toEqual([])
    expect(first.asks.list()).toHaveLength(1)
    client.close()
  })

  it("購読に押されたフレームが、hello のあとに押した順で取りこぼさず流れる", async () => {
    const { origin, first } = await start()
    const client = await connect(socketUrl(origin, TOKEN))
    const frames = await subscribeOver(client)
    expect((await nextFrame(frames))?.type).toBe("hello")

    // 読み手が取りに来る前に、oRPC の `EventPublisher` が捨て始める数（100件）より多く押す。
    const pushedAts = Array.from({ length: 150 }, (_, index) => index + 1)
    for (const at of pushedAts) {
      first.pushed(speechFrame("架空のセリフ", at))
    }

    const receivedAts: number[] = []
    for (const _ of pushedAts) {
      const frame = await nextFrame(frames)
      receivedAts.push(frame?.type === "events" ? (frame.events[0]?.at ?? -1) : -1)
    }
    expect(receivedAts).toEqual(pushedAts)
    client.close()
  })

  it("接続が切れると、次のフレームを待たずに購読が外れる", async () => {
    const { origin, first } = await start()
    const client = await connect(socketUrl(origin, TOKEN))
    await nextFrame(await subscribeOver(client))
    expect(first.subscriberCount()).toBe(1)

    client.close()
    await eventually(() => first.subscriberCount() === 0)

    expect(first.subscriberCount()).toBe(0)
  })
})
