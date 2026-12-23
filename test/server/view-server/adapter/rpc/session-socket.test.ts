import { createServer, request as httpRequest, type IncomingMessage, type Server } from "node:http"
import type { Duplex } from "node:stream"

import { createORPCClient, ORPCError } from "@orpc/client"
import { RPCLink } from "@orpc/client/websocket"
import type { ContractRouterClient } from "@orpc/contract"
import { afterEach, describe, expect, it } from "vitest"
import WebSocket from "ws"

import { createPromptImageShelf } from "../../../../../src/server/session-driver/core/prompt-image-shelf.ts"
import type { CommandSession } from "../../../../../src/server/session/core/command-session-port.ts"
import {
  attachSessionSocket,
  type SessionSocket,
} from "../../../../../src/server/view-server/adapter/rpc/session-socket.ts"
import { createStartupToken } from "../../../../../src/server/view-server/adapter/server.ts"
import type { CommandRefusalReason } from "../../../../../src/shared/command.ts"
import { SOCKET_MESSAGE_LIMIT } from "../../../../../src/shared/contract/session.ts"
import { FRAME_ERROR_REASON } from "../../../../../src/shared/frame-error-reason.ts"
import { PROTOCOL_VERSION, type ServerFrame } from "../../../../../src/shared/frame.ts"
import type { socketContract } from "../../../../../src/shared/rpc.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { SESSION_SOCKET_PATH } from "../../../../../src/shared/view-server/session-socket.ts"
import { createSocketRouter } from "../../../../../src/wiring/router.ts"
import { UNUSED_REPORT_EXPORT_PORTS } from "../../../../fixture/report-export.ts"
import { UNUSED_USER_PLAIN_WORD_PORTS } from "../../../../fixture/user-plain-word.ts"

// 会話は流さない（フレームの中身は初期状態と架空のセリフだけ）。
const TOKEN = createStartupToken()

/** ほかの持ち主が受ける upgrade の経路（この経路だけを譲る）。 */
const YIELDED_UPGRADE_PATH = "/other-socket"

/** WebSocket の close コード「Message Too Big」。 */
const MESSAGE_TOO_BIG = 1009

let running: { readonly server: Server; readonly socket: SessionSocket } | undefined = undefined

type Started = {
  readonly origin: string
  /** 手続き `host.openFile` が受け取ったパス（ほかの手続きの受け手は呼ばれない前提の架空のもの）。 */
  readonly openedFiles: readonly string[]
  readonly pushed: (frame: ServerFrame) => void
  /** いま購読している接続の数。 */
  readonly subscriberCount: () => number
  /** `onMessageFailure` に渡った値。 */
  readonly messageFailures: readonly unknown[]
  /** `onConnectionError` に渡った値。 */
  readonly connectionErrors: readonly unknown[]
}

/**
 * 呼ばれてはいけない口（このテストが送る手続きは `host.openFile` と、断られる `session.nudge` だけ）。
 */
function unexpected(): never {
  throw new Error("このテストでは呼ばれない口")
}

/** 仕事のとき・ターンの外にいるセッションの口（受け手へは渡らない前提の架空のもの）。 */
const IDLE_WORK_SESSION: CommandSession = {
  state: () => INITIAL_SESSION_STATE,
  modeSession: unexpected,
  driver: unexpected,
  restart: unexpected,
  generation: () => ({ emit: () => {}, diarySignal: new AbortController().signal }),
}

async function start(openFileResult = true): Promise<Started> {
  const server = createServer((_request, response) => {
    response.writeHead(404)
    response.end()
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  const port = address !== null && typeof address !== "string" ? address.port : 0
  const origin = `http://127.0.0.1:${String(port)}`

  const openedFiles: string[] = []
  const messageFailures: unknown[] = []
  const connectionErrors: unknown[] = []
  const subscribers = new Set<(frame: ServerFrame) => void>()
  const socket = attachSessionSocket({
    httpServer: server,
    token: TOKEN,
    origin,
    onMessageFailure: (error) => messageFailures.push(error),
    onConnectionError: (error) => connectionErrors.push(error),
    subscribe: (send) => {
      subscribers.add(send)
      send({
        type: "hello",
        protocolVersion: PROTOCOL_VERSION,
        state: INITIAL_SESSION_STATE,
      })
      return () => {
        subscribers.delete(send)
      }
    },
    socketRouter: createSocketRouter({
      session: {
        promptImageShelf: createPromptImageShelf(() => crypto.randomUUID()),
        rememberSessionDefault: unexpected,
        rememberBackgroundModels: unexpected,
        rememberSpeakingPace: unexpected,
        rememberGearPreference: unexpected,
        readRememberedDefaults: unexpected,
        readAchievementDay: unexpected,
        diary: { kind: "dont-write" },
        reserveSession: unexpected,
        withdrawSessionClaim: unexpected,
        setSessionPin: unexpected,
        renameSession: unexpected,
        isSessionOccupied: unexpected,
      },
      characterPack: {
        editCharacter: unexpected,
        createCharacter: unexpected,
        deleteCharacter: unexpected,
        refreshCharacters: unexpected,
        generateFromPortrait: unexpected,
      },
      item: {
        addItem: unexpected,
        removeItem: unexpected,
        setSeat: unexpected,
        clearSeat: unexpected,
      },
      chat: { forgetRememberedLine: unexpected },
      usageReview: {
        dismissUsageProposal: unexpected,
        adoptUsageProposal: unexpected,
        runner: { startReview: unexpected, runProposal: unexpected, interrupt: unexpected },
      },
      host: {
        openFile: (path) => {
          openedFiles.push(path)
          return Promise.resolve(openFileResult)
        },
        noticeView: unexpected,
      },
      reportExport: UNUSED_REPORT_EXPORT_PORTS,
      userPlainWord: UNUSED_USER_PLAIN_WORD_PORTS,
      workflowSetting: { changeWorkflowSetting: unexpected },
      diagnostic: { reportBrowserError: unexpected, reportRecommendationPressed: unexpected },
      experienceMetric: { recordSplit: unexpected },
    }),
    commandSession: IDLE_WORK_SESSION,
    yieldsUpgrade: (request) => request.url === YIELDED_UPGRADE_PATH,
  })

  running = { server, socket }
  return {
    origin,
    openedFiles,
    pushed: (frame) => {
      for (const send of subscribers) {
        send(frame)
      }
    },
    subscriberCount: () => subscribers.size,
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

type SocketClient = ContractRouterClient<typeof socketContract>

/** 接続の上に `/ws` の手続きの client を作る（ブラウザの `connectSessionSocket` と同じく、接続をそのまま `RPCLink` へ渡す）。 */
function clientOver(client: WebSocket): SocketClient {
  return createORPCClient(new RPCLink({ websocket: client }))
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
async function subscribeOver(client: WebSocket): Promise<AsyncIterator<ServerFrame>> {
  const frames = await clientOver(client).frame.subscribe()
  return frames[Symbol.asyncIterator]()
}

async function nextFrame(frames: AsyncIterator<ServerFrame>): Promise<ServerFrame | undefined> {
  const result = await frames.next()
  return result.done === true ? undefined : result.value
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

  it("正しいトークンで繋いで購読すると、最初に hello が届く", async () => {
    const started = await start()
    const client = await connect(socketUrl(started.origin, TOKEN))

    const frame = await nextFrame(await subscribeOver(client))

    expect(frame?.type).toBe("hello")
    if (frame?.type === "hello") {
      expect(frame.protocolVersion).toBe(PROTOCOL_VERSION)
      expect(frame.state).toEqual(INITIAL_SESSION_STATE)
    }
    client.close()
  })

  it("受け付けられなかった手続きには、定型文の理由を添えたエラーを返す", async () => {
    const started = await start(false)
    const client = await connect(socketUrl(started.origin, TOKEN))

    expect(await refusalOf(clientOver(client).host.openFile({ path: "src/架空.ts" }))).toEqual(
      REFUSED(FRAME_ERROR_REASON.openFileFailed),
    )
    client.close()
  })

  it("契約の断る条件（雑談の外の nudge）は受け手を呼ばずに断る", async () => {
    const started = await start()
    const client = await connect(socketUrl(started.origin, TOKEN))

    expect(await refusalOf(clientOver(client).session.nudge())).toEqual(
      REFUSED(FRAME_ERROR_REASON.nudgeOutsideChat),
    )
    client.close()
  })

  it("読めないメッセージは捨て、接続はそのまま使える", async () => {
    const started = await start()
    const client = await connect(socketUrl(started.origin, TOKEN))

    client.send("これは JSON ではない")
    client.send(JSON.stringify({ type: "prompt", text: "古い形の依頼" }))
    await clientOver(client).host.openFile({ path: "src/架空.ts" })

    expect(started.openedFiles).toEqual(["src/架空.ts"])
    expect(started.messageFailures).toEqual([])
    client.close()
  })

  it("上限を超えるメッセージを送った接続だけを閉じ、ほかの接続は使い続けられる", async () => {
    const started = await start()
    const oversized = await connect(socketUrl(started.origin, TOKEN))
    const other = await connect(socketUrl(started.origin, TOKEN))
    const closeCode = new Promise<number>((resolve) => {
      oversized.on("close", (code) => resolve(code))
    })

    oversized.send("x".repeat(SOCKET_MESSAGE_LIMIT.maxBytes + 1))

    expect(await closeCode).toBe(MESSAGE_TOO_BIG)
    await clientOver(other).host.openFile({ path: "src/架空.ts" })
    expect(started.openedFiles).toEqual(["src/架空.ts"])
    expect(started.connectionErrors).toHaveLength(1)
    other.close()
  })

  it("購読に押されたフレームが、hello のあとに押した順で取りこぼさず流れる", async () => {
    const started = await start()
    const client = await connect(socketUrl(started.origin, TOKEN))
    const frames = await subscribeOver(client)
    expect((await nextFrame(frames))?.type).toBe("hello")

    // 読み手が取りに来る前に、oRPC の `EventPublisher` が捨て始める数（100件）より多く押す。
    const pushedAts = Array.from({ length: 150 }, (_, index) => index + 1)
    for (const at of pushedAts) {
      started.pushed({
        type: "events",
        events: [{ at, event: { kind: "speech", text: "架空のセリフ", expression: "default" } }],
      })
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
    const started = await start()
    const client = await connect(socketUrl(started.origin, TOKEN))
    await nextFrame(await subscribeOver(client))
    expect(started.subscriberCount()).toBe(1)

    client.close()
    await eventually(() => started.subscriberCount() === 0)

    expect(started.subscriberCount()).toBe(0)
  })
})
