// ハブの HTTP サーバ。要求の行き先を決め、配信の口（`answerPageRoute`）か操作の口（`answerOperationRoute`）へ渡す。
// 要求ごとに持ち主から子の今を読むので、起動のあとで部屋が変わっても答えに映る。

import { realpathSync } from "node:fs"
import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http"
import process from "node:process"

import { errorMessage } from "../../src/browser/utils/error-message.ts"
import { userHomeDir } from "../../src/server/adapter/tsukumo-home.ts"
import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import {
  type HubExchange,
  type HubServerOptions,
  type WorktreeRemoval,
  writeText,
} from "./hub-exchange.ts"
import { answerOperationRoute } from "./hub-operation-route.ts"
import { answerPageRoute, isPageRoute } from "./hub-page-route.ts"
import { scanRooms } from "./hub-room-scan.ts"
import { readRepositoryWorktrees } from "./hub-worktree.ts"
import { hubRoutePath, routeRoomGridRequest } from "./room-grid.ts"
import { groupRooms, roomsInNumberOrder } from "./room-group.ts"
import type { HubChildState } from "./room-slot.ts"
import { createWorktreeRemovalRoutes } from "./worktree-remove-route.ts"

/** ハブのサーバを待ち受けさせるホスト。tsukumo のビューサーバと同じく外からは届かせない。 */
const BIND_HOST = "127.0.0.1"

export function createHubServer(hub: HubServerOptions): Server {
  const hubCheckout = realpathSync(REPOSITORY_ROOT)
  const removal: WorktreeRemoval = {
    hubCheckout,
    routes: createWorktreeRemovalRoutes({
      read: () => {
        const slots = scanRooms(hub.children.states())
        return { slots, repositories: readRepositoryWorktrees(slots, hub.cwd, userHomeDir(), true) }
      },
      hubCheckout,
      worktrees: hub.worktrees,
      stopChild: hub.children.stopChild,
    }),
  }
  return createServer((request, response) => {
    // 要求1件の失敗で常駐プロセスを落とさない。受け止めるのはここ1箇所。
    respond(request, response, hub, removal).catch((error: unknown) => {
      process.stderr.write(`格子の要求に答えられなかった: ${errorMessage(error)}\n`)
      if (!response.headersSent) {
        writeText(response, 500, "格子の要求に答えられなかった\n")
      }
    })
  })
}

/** ハブのページの URL（鍵入り）。 */
export function hubGridUrl(port: number, key: string): string {
  return `http://${BIND_HOST}:${String(port)}${hubRoutePath("grid", key)}`
}

/** ハブが今並べる部屋のポートを、番号の順に。 */
export function gridRoomPorts(children: readonly HubChildState[]): readonly number[] {
  return roomsInNumberOrder(groupRooms(scanRooms(children))).map(({ room }) => room.port)
}

/** OS に空きポートを選ばせて待ち受け、そのポート番号を返す。待ち受けられなければ即時終了。 */
export function listen(server: Server): Promise<number> {
  return new Promise((resolve) => {
    server.once("error", (error) => {
      process.stderr.write(`格子のサーバを待ち受けられなかった: ${error.message}\n`)
      process.exit(1)
    })
    server.listen(0, BIND_HOST, () => {
      const address = server.address()
      if (address === null || typeof address === "string") {
        process.stderr.write("格子のサーバの待ち受けポートを読めなかった\n")
        process.exit(1)
      }
      resolve(address.port)
    })
  })
}

/** ハブのサーバへの要求1件に答える。鍵と送り手の照合が先で、本文を読むのは口の中。 */
async function respond(
  request: IncomingMessage,
  response: ServerResponse,
  hub: HubServerOptions,
  removal: WorktreeRemoval,
): Promise<void> {
  const route = routeRoomGridRequest(
    {
      method: request.method ?? "",
      url: request.url ?? "/",
      ...(request.headers.origin === undefined ? {} : { origin: request.headers.origin }),
    },
    { key: hub.key, origin: `http://${BIND_HOST}:${String(request.socket.localPort)}` },
  )
  if (route.kind === "not-found") {
    writeText(response, 404, "not found\n")
    return
  }
  if (route.kind === "forbidden") {
    writeText(response, 403, "forbidden\n")
    return
  }
  const exchange: HubExchange = { request, response, hub, removal, states: hub.children.states() }
  await (isPageRoute(route)
    ? answerPageRoute(exchange, route)
    : answerOperationRoute(exchange, route))
}
