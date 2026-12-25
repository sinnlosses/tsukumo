// ハブのサーバの操作の口（`POST`）。鍵と送り手は `routeRoomGridRequest` が照らしたあとで、本文は口の中で読む。
// 打ち直しと「全部止めて終わる」の口は先に答えを返してから受け手を呼ぶ（受け手は子を起こすのに長く待つことがある）。

import type { IncomingMessage, ServerResponse } from "node:http"
import process from "node:process"

import { errorMessage } from "../../src/browser/utils/error-message.ts"
import { userHomeDir } from "../../src/server/adapter/tsukumo-home.ts"
import { parseJsonWith } from "../../src/shared/utils/parse-json.ts"
import { type HubExchange, writeText } from "./hub-exchange.ts"
import { scanRooms, servingRooms } from "./hub-room-scan.ts"
import { readRepositoryWorktrees, roomlessWorktreesOf } from "./hub-worktree.ts"
import { isDirectory, pathExists } from "./path-probe.ts"
import { type ReopenRequest, reopenRequestSchema } from "./reopen-hub.ts"
import { type ChildRouteKind, roomBringToFrontReply } from "./room-grid.ts"
import {
  createWorktreeReply,
  HUB_STOPPING,
  openRoomLogReply,
  parseAddRoomBody,
  parseCreateWorktreeBody,
  ROOM_MISSING,
  type RoomOperationReply,
  startRoomReply,
  stopRoomReply,
} from "./room-operation.ts"
import { childPlaceOf } from "./room-slot.ts"
import { isBranchName, readCreationChoices } from "./worktree-git.ts"
import type { WorktreeRouteReply } from "./worktree-remove-route.ts"

/** 頼みの本文の上限。超えた本文は読み捨てて断る。 */
const REQUEST_BODY_LIMIT_BYTES = 16 * 1024

type OperationKind =
  | "reopen"
  | "stop-all"
  | "bring-to-front"
  | "add-room"
  | "create-worktree"
  | "inspect-worktree"
  | "remove-worktree"
  | ChildRouteKind

type RouteOf<K extends OperationKind> = K extends ChildRouteKind
  ? { readonly kind: K; readonly child: number }
  : K extends "bring-to-front"
    ? { readonly kind: K; readonly port: number }
    : { readonly kind: K }

export type OperationRoute<K extends OperationKind = OperationKind> = {
  [P in K]: RouteOf<P>
}[K]

type Handlers = {
  readonly [K in OperationKind]: (exchange: HubExchange, route: RouteOf<K>) => Promise<void> | void
}

type ReopenBody =
  | { readonly kind: "ok"; readonly request: ReopenRequest }
  | { readonly kind: "invalid"; readonly reason: string }

const OPERATION_HANDLERS = {
  reopen: handleReopen,
  "stop-all": handleStopAll,
  "bring-to-front": handleBringToFront,
  "add-room": handleAddRoom,
  "create-worktree": handleCreateWorktree,
  "inspect-worktree": handleInspectWorktree,
  "remove-worktree": handleRemoveWorktree,
  "stop-room": handleStopRoom,
  "restart-room": handleRestartRoom,
  "open-room-log": handleOpenRoomLog,
} satisfies Handlers

export async function answerOperationRoute(
  exchange: HubExchange,
  route: OperationRoute,
): Promise<void> {
  await callHandler(exchange, route.kind, route)
}

function callHandler<K extends OperationKind>(
  exchange: HubExchange,
  kind: K,
  route: RouteOf<K>,
): Promise<void> | void {
  const handler: Handlers[K] = OPERATION_HANDLERS[kind]
  return handler(exchange, route)
}

async function handleReopen({ request, response, hub }: HubExchange): Promise<void> {
  const body = await readBody(request)
  if (hub.isStopping()) {
    writeText(response, 503, `${HUB_STOPPING}\n`)
    return
  }
  const reopen = parseReopenBody(body)
  if (reopen.kind === "invalid") {
    writeText(response, 400, `${reopen.reason}\n`)
    return
  }
  writeText(response, 202, "受けた\n")
  runAfterReply(() => hub.onReopen(reopen.request))
}

function handleStopAll({ response, hub }: HubExchange): void {
  writeText(response, 202, "止める\n")
  runAfterReply(hub.onStopAll)
}

/** ページから port だけを受けて所在を読み直し、その部屋の URL と cwd をホストに渡す。 */
async function handleBringToFront(
  { response, hub, states }: HubExchange,
  route: RouteOf<"bring-to-front">,
): Promise<void> {
  const { bringViewToFront } = hub.host
  if (bringViewToFront === undefined) {
    writeText(response, 404, "not found\n")
    return
  }
  // ハブの子は自分のタブを持たない（`TSUKUMO_OPEN_VIEW=0`）ので、前に出すのは外の部屋だけ。
  const room = servingRooms(states).find(
    ({ location, owner }) => location.port === route.port && owner.kind === "external",
  )?.location
  const reply = roomBringToFrontReply(
    room === undefined
      ? { kind: "room-missing" }
      : await bringViewToFront({ url: room.url, cwd: room.cwd }),
  )
  writeText(response, reply.status, reply.body)
}

async function handleAddRoom({ request, response, hub, states }: HubExchange): Promise<void> {
  const body = await readBody(request)
  if (hub.isStopping()) {
    writeText(response, 503, HUB_STOPPING)
    return
  }
  const added = parseAddRoomBody(body, {
    worktrees: roomlessWorktreesOf(
      readRepositoryWorktrees(scanRooms(states), hub.cwd, userHomeDir(), false),
    ),
    home: userHomeDir(),
    isDirectory,
  })
  writeReply(
    response,
    added.kind === "invalid"
      ? { status: 400, body: added.reason }
      : startRoomReply(hub.children.start(added.cwd)),
  )
}

async function handleCreateWorktree({
  request,
  response,
  hub,
  states,
}: HubExchange): Promise<void> {
  const body = await readBody(request)
  if (hub.isStopping()) {
    writeReply(response, { status: 503, body: HUB_STOPPING })
    return
  }
  const created = parseCreateWorktreeBody(body, {
    repositories: readRepositoryWorktrees(scanRooms(states), hub.cwd, userHomeDir(), false),
    readChoices: readCreationChoices,
    isBranchName,
    exists: pathExists,
    creating: states.flatMap((state) => (state.kind === "preparing" ? [state.cwd] : [])),
  })
  if (created.kind === "invalid") {
    writeReply(response, { status: 400, body: created.reason })
    return
  }
  const { creation } = created
  writeReply(
    response,
    createWorktreeReply(
      hub.children.startPrepared(
        { cwd: creation.place, repositoryCwd: creation.repositoryCwd },
        (report) => hub.worktrees.create(creation, report),
      ),
    ),
  )
}

async function handleInspectWorktree({ request, response, removal }: HubExchange): Promise<void> {
  writeRouteReply(response, await removal.routes.inspect(await readBody(request)))
}

async function handleRemoveWorktree({
  request,
  response,
  hub,
  removal,
}: HubExchange): Promise<void> {
  const body = await readBody(request)
  writeRouteReply(
    response,
    hub.isStopping()
      ? { status: 503, body: HUB_STOPPING, json: false }
      : await removal.routes.remove(body),
  )
}

async function handleStopRoom(
  { response, hub }: HubExchange,
  route: RouteOf<"stop-room">,
): Promise<void> {
  writeReply(response, stopRoomReply(await hub.children.stopChild(route.child)))
}

async function handleRestartRoom(
  { response, hub }: HubExchange,
  route: RouteOf<"restart-room">,
): Promise<void> {
  writeReply(
    response,
    hub.isStopping()
      ? { status: 503, body: HUB_STOPPING }
      : startRoomReply(await hub.children.restartChild(route.child)),
  )
}

/** 開くパスは要求から受けず、持ち主が覚えた子のログのパスだけにする。 */
async function handleOpenRoomLog(
  { response, hub, states }: HubExchange,
  route: RouteOf<"open-room-log">,
): Promise<void> {
  const child = states.map(childPlaceOf).find(({ index }) => index === route.child)
  writeReply(
    response,
    child === undefined
      ? { status: 404, body: ROOM_MISSING }
      : openRoomLogReply(
          child.logPath,
          await hub.host.openFile({ path: child.logPath, cwd: hub.cwd }),
        ),
  )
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

/** 答えを返したあとに進める頼みの失敗は、ここ1箇所で受けて端末に出す。 */
function runAfterReply(work: () => Promise<void>): void {
  work().catch((error: unknown) => {
    process.stderr.write(`受けた頼みを進められなかった: ${errorMessage(error)}\n`)
  })
}

function writeReply(response: ServerResponse, reply: RoomOperationReply): void {
  writeText(response, reply.status, reply.body)
}

function writeRouteReply(response: ServerResponse, reply: WorktreeRouteReply): void {
  if (!reply.json) {
    writeText(response, reply.status, reply.body)
    return
  }
  response.writeHead(reply.status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  })
  response.end(reply.body)
}
