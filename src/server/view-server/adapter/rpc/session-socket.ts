// 押し出し（フレーム）の購読とコマンドの手続きが通る WebSocket の境界（`GET /ws?t=<起動トークン>`）。
// ここは `listen` 済みのサーバに upgrade の受け口を足すだけで、自分では listen しない。
//
// 1本の接続の上は、すべて oRPC の手続きの要求と応答（`RPCHandler`）。
// サーバに1つの手続き（`serverContract`）はここで受け、残り（コマンド）は要求のヘッダの番号が指すセッション1件の受け口へ渡す。
//
// 安全のための決まり:
//   - 起動トークン（`createStartupToken`）が合わないと upgrade をしない
//   - `Origin` があれば自分のオリジンと一致すること（無ければ通す）
//   - 断るときの理由は定型文だけ（会話の内容を混ぜない）。読めないメッセージは中身をどこにも出さずに捨てる

import type { IncomingMessage, Server } from "node:http"
import type { Duplex } from "node:stream"

import { createORPCErrorConstructorMap, type Router } from "@orpc/server"
import { StandardRPCHandler } from "@orpc/server/standard"
import { RPCHandler } from "@orpc/server/websocket"
import { type RawData, WebSocketServer } from "ws"

import { COMMAND_ERRORS } from "../../../../shared/command.ts"
import { SOCKET_MESSAGE_LIMIT } from "../../../../shared/contract/session.ts"
import { FRAME_ERROR_REASON } from "../../../../shared/frame-error-reason.ts"
import type { commandContract, serverContract } from "../../../../shared/rpc.ts"
import { SESSION_SOCKET_PATH } from "../../../../shared/view-server/session-socket.ts"
import type { SessionManager } from "../../../session/core/session-manager-port.ts"
import { isConnectionGranted } from "../../core/connection-grant.ts"
import { type CommandRpcContext, type RpcContext, rpcContextOf } from "./rpc-guard.ts"
import { addressedEndpoint, type SessionEndpoints } from "./session-endpoint.ts"

/**
 * 受け取るメッセージ1件の上限（バイト）。導き方は `SOCKET_MESSAGE_LIMIT` が持つ。
 *
 * 依頼の文面の上限はこれとは別に効いている（zod の `MAX_PROMPT_TEXT_LENGTH`）ので、ここを上げても送れる文面は長くならない。
 */
const MAX_MESSAGE_BYTES = SOCKET_MESSAGE_LIMIT.maxBytes

export type SessionSocketOptions = {
  /** listen 済みの HTTP サーバ。 */
  readonly httpServer: Server
  readonly token: string
  /** 自分のオリジン（`http://127.0.0.1:<port>`）。`Origin` ヘッダの照合に使う。 */
  readonly origin: string
  readonly serverRouter: ServerRouter
  readonly sessions: SessionEndpoints<SessionCommandEndpoint>
  /**
   * 同じサーバに upgrade の受け口を足したほかの持ち主が受ける upgrade か。
   * そうならここは断らずに触らない（断りの 403 を書くと、あちらが繋いだ接続を壊す）。
   */
  readonly yieldsUpgrade: (request: IncomingMessage) => boolean
  /** 手続きの処理が失敗したときに呼ぶ（読めない要求は oRPC が黙って捨てるので、ここには来ない）。 */
  readonly onMessageFailure: (error: unknown) => void
  /** 接続が `error`（上限を超えるメッセージなど）を出したときに呼ぶ。`ws` が接続を閉じてから呼ぶので、閉じ直さない。 */
  readonly onConnectionError: (error: unknown) => void
}

/** `/ws` の手続きのうち、サーバに1つのものを束ねたルータ。 */
type ServerRouter = Router<typeof serverContract, RpcContext>

/** コマンドを受けるセッション1件。 */
export type SessionCommandEndpoint = {
  readonly manager: Pick<SessionManager, "commandSession">
  readonly commandHandler: StandardRPCHandler<CommandRpcContext>
}

const commandErrors = createORPCErrorConstructorMap(COMMAND_ERRORS)

export type SessionSocket = {
  /** upgrade の受け口を外し、開いている接続を閉じる。 */
  readonly close: () => void
}

export function createCommandHandler(
  router: Router<typeof commandContract, CommandRpcContext>,
): StandardRPCHandler<CommandRpcContext> {
  return new StandardRPCHandler(router)
}

/**
 * HTTP サーバに WebSocket の受け口を足す。listen はしない（呼び出し側が済ませている）。
 *
 * 接続しただけでは購読に加わらない。
 * ブラウザが `frame.subscribe` を呼ぶと、`hello` が1つ届いてから `events` が流れ始める（順序を決めているのは購読の元の側）。
 * 接続が切れると oRPC が手続きの `signal` を中断し、購読が外れる。
 */
export function attachSessionSocket(options: SessionSocketOptions): SessionSocket {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES })
  const procedures = new RPCHandler(options.serverRouter, {
    interceptors: [
      async ({ next, request, context }) => {
        const received = await next()
        if (received.matched) {
          return received
        }
        const endpoint = addressedEndpoint(options.sessions, request.headers)
        if (endpoint === undefined) {
          throw commandErrors.REFUSED({ data: { reason: FRAME_ERROR_REASON.sessionSlotVacant } })
        }
        return endpoint.commandHandler.handle(request, {
          context: { ...context, session: endpoint.manager.commandSession },
        })
      },
    ],
  })

  const onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
    if (options.yieldsUpgrade(request)) {
      return
    }
    if (!isAllowedUpgrade(request, options)) {
      // 理由は返さない（トークンの有無を探る手掛かりを増やさない）。
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n")
      socket.end()
      return
    }

    sockets.handleUpgrade(request, socket, head, (connection) => {
      sockets.emit("connection", connection, request)
    })
  }

  options.httpServer.on("upgrade", onUpgrade)

  sockets.on("connection", (connection, request: IncomingMessage) => {
    // 照合の材料は upgrade の要求から写す（手続きの前のミドルウェア `rpcGuard` がもう一度見る）。
    const context = rpcContextOf(request, {
      startupToken: options.token,
      serverOrigin: options.origin,
    })

    connection.on("message", (data: RawData) => {
      // 読めないメッセージ（手続きの要求の形でないもの）は oRPC が黙って捨てる。
      // 受け口の既定（`upgrade`）は処理の失敗を `console.error` へ出し、その理由には届いた文面（会話の内容）の断片が入りうるので、`message` で受けて自前で捕まえる。
      procedures.message(connection, messageText(data), { context }).catch(options.onMessageFailure)
    })
    connection.on("error", options.onConnectionError)
    connection.on("close", () => {
      procedures.close(connection)
    })
  })

  return {
    close: () => {
      options.httpServer.off("upgrade", onUpgrade)
      for (const connection of sockets.clients) {
        connection.terminate()
      }
      sockets.close()
    },
  }
}

/**
 * upgrade を通してよいか。経路・起動トークン・`Origin` の3つを見る。
 * `Origin` が無いとき（ブラウザ経由でない呼び出し）は通す。
 */
function isAllowedUpgrade(request: IncomingMessage, options: SessionSocketOptions): boolean {
  const url = new URL(request.url ?? "/", options.origin)
  if (url.pathname !== SESSION_SOCKET_PATH) {
    return false
  }
  return isConnectionGranted(
    rpcContextOf(request, { startupToken: options.token, serverOrigin: options.origin }),
  )
}

/** `ws` が渡してくる3つの形（Buffer / Buffer の並び / ArrayBuffer）を文字列にする。 */
function messageText(data: RawData): string {
  if (Array.isArray(data)) {
    return Buffer.concat(data).toString("utf8")
  }
  return Buffer.isBuffer(data)
    ? data.toString("utf8")
    : Buffer.from(new Uint8Array(data)).toString("utf8")
}
