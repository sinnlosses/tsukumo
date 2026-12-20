// ハブの HTTP サーバ。格子のページを配り、ページと打ち直したハブからの要求に答える。
// 要求ごとに `page` を呼んで今の部屋の出どころを読むので、起動のあとで出どころが変わっても答えに映る。
// 頼みを受ける口は先に答えを返してから受け手を呼ぶ（受け手は子を起こすのに長く待つことがある）。

import { statSync } from "node:fs"
import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http"
import { basename } from "node:path"
import process from "node:process"

import { roomName } from "../../src/browser/components/frame/screen-nav/domain/room.ts"
import { errorMessage } from "../../src/browser/utils/error-message.ts"
import { userHomeDir } from "../../src/server/adapter/tsukumo-home.ts"
import type { Host } from "../../src/server/host/core/host.ts"
import {
  defaultInstanceLocationDir,
  type InstanceLocation,
} from "../../src/server/view-server/adapter/instance-location-file.ts"
import { parseJsonWith } from "../../src/shared/utils/parse-json.ts"
import { queryGit } from "../shared/git-query.ts"
import { readServingInstanceLocations } from "../shared/live-instance-location.ts"
import { type ReopenRequest, reopenRequestSchema } from "./reopen-hub.ts"
import { buildRoomGridHtml } from "./room-grid-page.ts"
import {
  type GridChild,
  roomBringToFrontOf,
  roomBringToFrontReply,
  roomGridBringToFrontPath,
  roomGridPath,
  roomGridStopAllPath,
  roomLocations,
  type RoomSource,
  routeRoomGridRequest,
  type Room,
} from "./room-grid.ts"
import { groupRooms, roomsInNumberOrder } from "./room-group.ts"
import { readRoomRepository, ROOM_GIT_TIMEOUT_MS } from "./room-repository.ts"

/** ハブのサーバを待ち受けさせるホスト。tsukumo のビューサーバと同じく外からは届かせない。 */
const BIND_HOST = "127.0.0.1"

/** 頼みの本文の上限。超えた本文は読み捨てて断る。 */
const REQUEST_BODY_LIMIT_BYTES = 16 * 1024

/** ハブのサーバが要求に答えるのに要るもの。`children` はハブが起こした子で、「全部止めて終わる」で止まる。 */
export type HubPage = {
  readonly key: string
  readonly source: RoomSource
  readonly host: Host
  readonly children: readonly GridChild[]
}

/** `isStopping` が真のあいだは打ち直しの頼みを 503 で断り、受け手を呼ばない。 */
type HubServerOptions = {
  readonly page: () => HubPage
  readonly isStopping: () => boolean
  readonly onReopen: (request: ReopenRequest) => Promise<void>
  readonly onStopAll: () => Promise<void>
}

type ReopenBody =
  | { readonly kind: "ok"; readonly request: ReopenRequest }
  | { readonly kind: "invalid"; readonly reason: string }

export function createHubServer(hub: HubServerOptions): Server {
  return createServer((request, response) => {
    // 要求1件の失敗で常駐プロセスを落とさない。受け止めるのはここ1箇所。
    respond(request, response, hub).catch((error: unknown) => {
      process.stderr.write(`格子の要求に答えられなかった: ${errorMessage(error)}\n`)
      if (!response.headersSent) {
        writeText(response, 500, "格子の要求に答えられなかった\n")
      }
    })
  })
}

/** 格子のページの URL（鍵入り）。 */
export function hubGridUrl(port: number, key: string): string {
  return `http://${BIND_HOST}:${String(port)}${roomGridPath(key)}`
}

/** 格子が `source` で今並べる部屋のポートを、番号の順に。 */
export function gridRoomPorts(source: RoomSource): readonly number[] {
  return roomsInNumberOrder(groupRooms(scanRooms(source))).map(({ room }) => room.port)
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

/** 生きている所在のうち、格子が `source` で今並べる部屋の所在。 */
function servingRooms(source: RoomSource): readonly InstanceLocation[] {
  return roomLocations(source, readServingInstanceLocations(defaultInstanceLocationDir()))
}

/**
 * ハブのサーバへの要求1件に答える。格子のページは読み込むたびに部屋を拾い直して組み立てる。
 * 部屋のタブへの移動は、ページから port だけを受けて所在を読み直し、その部屋の URL と cwd をホストに渡す。
 */
async function respond(
  request: IncomingMessage,
  response: ServerResponse,
  hub: HubServerOptions,
): Promise<void> {
  const page = hub.page()
  const route = routeRoomGridRequest(
    {
      method: request.method ?? "",
      url: request.url ?? "/",
      ...(request.headers.origin === undefined ? {} : { origin: request.headers.origin }),
    },
    { key: page.key, origin: `http://${BIND_HOST}:${String(request.socket.localPort)}` },
  )
  const bringViewToFront = roomBringToFrontOf(page.source, page.host)
  switch (route.kind) {
    case "not-found":
      writeText(response, 404, "not found\n")
      return
    case "forbidden":
      writeText(response, 403, "forbidden\n")
      return
    case "reopen": {
      const body = await readBody(request)
      if (hub.isStopping()) {
        writeText(response, 503, "ハブは止めている最中\n")
        return
      }
      const reopen = parseReopenBody(body)
      if (reopen.kind === "invalid") {
        writeText(response, 400, `${reopen.reason}\n`)
        return
      }
      writeText(response, 202, "受けた\n")
      runAfterReply(() => hub.onReopen(reopen.request))
      return
    }
    case "stop-all":
      writeText(response, 202, "止める\n")
      runAfterReply(hub.onStopAll)
      return
    case "bring-to-front": {
      if (bringViewToFront === undefined) {
        writeText(response, 404, "not found\n")
        return
      }
      const room = servingRooms(page.source).find((location) => location.port === route.port)
      const reply = roomBringToFrontReply(
        room === undefined
          ? { kind: "room-missing" }
          : await bringViewToFront({ url: room.url, cwd: room.cwd }),
      )
      writeText(response, reply.status, reply.body)
      return
    }
    case "grid": {
      response.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
      })
      response.end(
        buildRoomGridHtml(scanRooms(page.source), {
          reloadHref: roomGridPath(page.key),
          ...(bringViewToFront === undefined
            ? {}
            : { bringToFrontHref: roomGridBringToFrontPath(page.key) }),
          stopAll: {
            href: roomGridStopAllPath(page.key),
            roomPorts: servingRooms({ kind: "spawned", children: page.children }).map(
              (location) => location.port,
            ),
          },
        }),
      )
      return
    }
  }
}

/** 本文を読む。上限を超えた本文は読み捨てて undefined。 */
async function readBody(request: IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    size += buffer.length
    if (size <= REQUEST_BODY_LIMIT_BYTES) {
      chunks.push(buffer)
    }
  }
  return size <= REQUEST_BODY_LIMIT_BYTES ? Buffer.concat(chunks).toString("utf8") : undefined
}

/** 打ち直しの頼みの本文を境界で parse する。`cwd` は実在するディレクトリだけ受ける。 */
function parseReopenBody(body?: string): ReopenBody {
  if (body === undefined) {
    return { kind: "invalid", reason: "本文が大きすぎる" }
  }
  const request = parseJsonWith(reopenRequestSchema, body)
  if (request === undefined) {
    return { kind: "invalid", reason: "本文の形が違う" }
  }
  if (!isDirectory(request.cwd)) {
    return { kind: "invalid", reason: `実在するディレクトリでない: ${request.cwd}` }
  }
  return { kind: "ok", request }
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    // 無い・読めないパスはディレクトリとして受けない
    return false
  }
}

/** 答えを返したあとに進める頼みの失敗は、ここ1箇所で受けて端末に出す。 */
function runAfterReply(work: () => Promise<void>): void {
  work().catch((error: unknown) => {
    process.stderr.write(`受けた頼みを進められなかった: ${errorMessage(error)}\n`)
  })
}

function writeText(response: ServerResponse, status: number, body: string): void {
  response.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
  })
  response.end(body)
}

/** 生きている所在を読み、`source` に当たるものを部屋にする。 */
function scanRooms(source: RoomSource): readonly Room[] {
  return servingRooms(source).map((location) => buildRoom(location))
}

/** 部屋1件ぶんの表示用の情報を組み立てる。ブランチ・リポジトリが取れないときは欄を空けるだけでマスは出す。 */
function buildRoom(location: InstanceLocation): Room {
  const repository = readRoomRepository(location.cwd, userHomeDir())
  return {
    port: location.port,
    name: roomName(location.port),
    url: location.url,
    worktree: basename(location.cwd),
    branch: gitBranch(location.cwd),
    ...(repository === undefined ? {} : { repository }),
  }
}

/** その cwd で `git branch --show-current` を引く。取れない・時間切れ・detached HEAD なら undefined。 */
function gitBranch(cwd: string): string | undefined {
  const branch = queryGit(cwd, ["branch", "--show-current"], {
    timeoutMs: ROOM_GIT_TIMEOUT_MS,
  })?.trim()
  return branch === "" ? undefined : branch
}
