// ハブの HTTP サーバ。格子のページ（文字列のページと、React のページの殻・組み立て物・表示の形）を配り、ページと打ち直したハブからの要求に答える。
// 要求ごとに持ち主から子の今を読み、所在を拾い直すので、起動のあとで部屋が変わっても答えに映る。
// 打ち直しと「全部止めて終わる」の口は先に答えを返してから受け手を呼ぶ（受け手は子を起こすのに長く待つことがある）。

import { lstatSync, realpathSync, statSync } from "node:fs"
import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http"
import { basename } from "node:path"
import process from "node:process"

import { roomName } from "../../src/browser/components/frame/screen-nav/domain/room.ts"
import { errorMessage } from "../../src/browser/utils/error-message.ts"
import { userHomeDir } from "../../src/server/adapter/tsukumo-home.ts"
import type { Host } from "../../src/server/host/core/host.ts"
import { bundledFileOf, type UiBundle } from "../../src/server/view-server/adapter/build/bundle.ts"
import {
  defaultInstanceLocationDir,
  type InstanceLocation,
} from "../../src/server/view-server/adapter/instance-location-file.ts"
import { writeBundledAsset } from "../../src/server/view-server/adapter/view-response.ts"
import type { AppearanceColorOverride } from "../../src/shared/session/gear-preference.ts"
import { parseJsonWith } from "../../src/shared/utils/parse-json.ts"
import { queryGit } from "../shared/git-query.ts"
import { readServingInstanceLocations } from "../shared/live-instance-location.ts"
import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import { buildHubShell, HUB_CONTENT_SECURITY_POLICY } from "./hub-shell.ts"
import { buildHubSnapshot, type HubView } from "./hub-snapshot.ts"
import { readRepositoryWorktrees, roomlessWorktreesOf } from "./hub-worktree.ts"
import { type ReopenRequest, reopenRequestSchema } from "./reopen-hub.ts"
import { buildRoomGridHtml } from "./room-grid-page.ts"
import {
  roomBringToFrontReply,
  roomGridBringToFrontPath,
  roomGridPath,
  roomGridStopAllPath,
  routeRoomGridRequest,
  type Room,
} from "./room-grid.ts"
import { groupRooms, roomsInNumberOrder } from "./room-group.ts"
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
import { readRoomRepository, ROOM_GIT_TIMEOUT_MS } from "./room-repository.ts"
import {
  childPlaceOf,
  type HubChildState,
  hubChildrenOf,
  type ListedLocation,
  listedLocations,
  type RoomSlot,
  type RowOnlySlot,
  type RunningSlot,
} from "./room-slot.ts"
import type { HubChildren } from "./spawn-children.ts"
import { creationChoiceOf, type HubWorktrees } from "./worktree-create.ts"
import { isBranchName, readCreationChoices } from "./worktree-git.ts"
import { createWorktreeRemovalRoutes, type WorktreeRouteReply } from "./worktree-remove-route.ts"
import { removableWorktreePaths } from "./worktree-remove.ts"
import { readWorktreeStates } from "./worktree-state-read.ts"

/** ハブのサーバを待ち受けさせるホスト。tsukumo のビューサーバと同じく外からは届かせない。 */
const BIND_HOST = "127.0.0.1"

/** 頼みの本文の上限。超えた本文は読み捨てて断る。 */
const REQUEST_BODY_LIMIT_BYTES = 16 * 1024

/**
 * `children` はハブが起こした子の持ち主で、部屋の操作の宛先は子の番号だけ。`worktrees` は作業ツリーの操作の口。
 * `isStopping` が真のあいだは打ち直し・追加・作業ツリーの作成・起こし直しを 503 で断り、受け手も持ち主も呼ばない。
 */
type HubServerOptions = {
  readonly key: string
  /** ハブを打った cwd。そのリポジトリの作業ツリーも並べる。 */
  readonly cwd: string
  readonly host: Host
  /** 起動時に読んだ React のページの組み立て物（`UI_TARGETS` の `hub`）。 */
  readonly pageBundle: UiBundle
  /** 歯車の色の上書き。殻を返すたびに読む。 */
  readonly readAppearanceColor: () => AppearanceColorOverride
  readonly worktrees: HubWorktrees
  readonly children: Pick<
    HubChildren,
    "start" | "startPrepared" | "stopChild" | "restartChild" | "states" | "revision"
  >
  readonly isStopping: () => boolean
  readonly onReopen: (request: ReopenRequest) => Promise<void>
  readonly onStopAll: () => Promise<void>
}

type ReopenBody =
  | { readonly kind: "ok"; readonly request: ReopenRequest }
  | { readonly kind: "invalid"; readonly reason: string }

/** 作業ツリーの検査と削除の口と、ハブ自身を起こしたチェックアウトの根（realpath）。 */
type WorktreeRemoval = {
  readonly hubCheckout: string
  readonly routes: ReturnType<typeof createWorktreeRemovalRoutes>
}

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

/** 格子のページの URL（鍵入り）。 */
export function hubGridUrl(port: number, key: string): string {
  return `http://${BIND_HOST}:${String(port)}${roomGridPath(key)}`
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

/** 生きている所在のうち、ハブが今並べる部屋の所在と持ち主。 */
function servingRooms(children: readonly HubChildState[]): readonly ListedLocation[] {
  return listedLocations(
    readServingInstanceLocations(defaultInstanceLocationDir()),
    hubChildrenOf(children),
  )
}

/**
 * ハブのサーバへの要求1件に答える。格子のページは読み込むたびに部屋を拾い直して組み立てる。
 * 部屋のタブへの移動は、ページから port だけを受けて所在を読み直し、その部屋の URL と cwd をホストに渡す。
 */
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
  const { bringViewToFront } = hub.host
  const states = hub.children.states()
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
      return
    }
    case "add-room": {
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
      return
    }
    case "create-worktree": {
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
      return
    }
    case "inspect-worktree":
      writeRouteReply(response, await removal.routes.inspect(await readBody(request)))
      return
    case "remove-worktree": {
      const body = await readBody(request)
      writeRouteReply(
        response,
        hub.isStopping()
          ? { status: 503, body: HUB_STOPPING, json: false }
          : await removal.routes.remove(body),
      )
      return
    }
    case "stop-room":
      writeReply(response, stopRoomReply(await hub.children.stopChild(route.child)))
      return
    case "restart-room":
      writeReply(
        response,
        hub.isStopping()
          ? { status: 503, body: HUB_STOPPING }
          : startRoomReply(await hub.children.restartChild(route.child)),
      )
      return
    case "open-room-log": {
      // 開くパスは要求から受けず、持ち主が覚えた子のログのパスだけにする。
      const child = states.map(childPlaceOf).find(({ index }) => index === route.child)
      writeReply(
        response,
        child === undefined
          ? { status: 404, body: ROOM_MISSING }
          : openRoomLogReply(child.logPath, await hub.host.openFile(child.logPath)),
      )
      return
    }
    case "worktree-states": {
      const repositories = readRepositoryWorktrees(scanRooms(states), hub.cwd, userHomeDir(), false)
      const readings = await readWorktreeStates(
        repositories.flatMap(({ worktrees }) => worktrees.map(({ path }) => path)),
      )
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      })
      response.end(JSON.stringify({ states: readings }))
      return
    }
    case "revision":
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      })
      response.end(JSON.stringify({ revision: hub.children.revision() }))
      return
    case "grid": {
      const view = readHubView(hub, states, removal.hubCheckout)
      response.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
      })
      response.end(
        buildRoomGridHtml(view.slots, {
          reloadHref: roomGridPath(hub.key),
          ...(view.canBringToFront ? { bringToFrontHref: roomGridBringToFrontPath(hub.key) } : {}),
          stopAll: { href: roomGridStopAllPath(hub.key), roomPorts: view.stopAllRoomPorts },
          actions: { key: hub.key, revision: view.revision },
          addRoom: view.addRoom,
          repositories: view.repositories,
          removableWorktrees: view.removableWorktrees,
        }),
      )
      return
    }
    case "grid-next":
      response.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "content-security-policy": HUB_CONTENT_SECURITY_POLICY,
      })
      response.end(buildHubShell(hub.readAppearanceColor()))
      return
    case "snapshot":
      response.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
      })
      response.end(JSON.stringify(buildHubSnapshot(readHubView(hub, states, removal.hubCheckout))))
      return
    case "asset": {
      const file = bundledFileOf("hub", hub.pageBundle, route.name)
      if (file === undefined) {
        writeText(response, 404, "not found\n")
        return
      }
      writeBundledAsset(
        request,
        response,
        { kind: "bundle", bundle: hub.pageBundle },
        file.contentType,
        () => file.content,
      )
      return
    }
  }
}

/**
 * 文字列のページと snapshot が映すもの。部屋を拾い直し、作業ツリー・追加の選択肢・消せるパス・版を1回の要求ぶん読む。
 * 「全部止めて終わる」で止まるのはハブが起こした部屋だけ。
 */
function readHubView(
  hub: HubServerOptions,
  states: readonly HubChildState[],
  hubCheckout: string,
): HubView {
  const slots = scanRooms(states)
  const repositories = readRepositoryWorktrees(slots, hub.cwd, userHomeDir(), true)
  return {
    slots,
    repositories,
    addRoom: {
      worktrees: roomlessWorktreesOf(repositories),
      creations: repositories.flatMap((entry) => {
        const [main] = entry.worktrees
        const choices = main === undefined ? undefined : readCreationChoices(main.path)
        const creation =
          choices === undefined ? undefined : creationChoiceOf(entry, choices, pathExists)
        return creation === undefined ? [] : [creation]
      }),
      home: userHomeDir(),
    },
    removableWorktrees: removableWorktreePaths({ repositories, slots, hubCheckout }),
    stopAllRoomPorts: slots.flatMap((slot) =>
      slot.kind === "running" && slot.owner.kind === "spawned" ? [slot.room.port] : [],
    ),
    revision: hub.children.revision(),
    canBringToFront: hub.host.bringViewToFront !== undefined,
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

/** 何かが置かれているか。指す先の無いシンボリックリンクも置かれているものとして数える。 */
function pathExists(path: string): boolean {
  try {
    lstatSync(path)
    return true
  } catch {
    // 無い・読めないパスは置かれていないものとして扱う
    return false
  }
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

function writeText(response: ServerResponse, status: number, body: string): void {
  response.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
  })
  response.end(body)
}

/** 生きている所在を読んで並べるものを持ち主つきの部屋にし、ハブの子の起動中・失敗を行にして足す。 */
function scanRooms(children: readonly HubChildState[]): readonly RoomSlot[] {
  const rooms = servingRooms(children).map(({ location, owner }): RunningSlot => ({
    kind: "running",
    room: buildRoom(location),
    owner,
  }))
  return [...rooms, ...children.flatMap((state) => rowOnlySlot(state))]
}

/**
 * 準備中・起動中・失敗の子の行。準備中は準備の段の、起動中は部屋の段の起動中の行にする。
 * 作業ツリーとリポジトリは部屋と同じ読み方で cwd から読み、まだ無い置き場の行は `repositoryCwd` からリポジトリを読む。
 */
function rowOnlySlot(state: HubChildState): readonly RowOnlySlot[] {
  if (state.kind === "running" || state.kind === "stopping") {
    return []
  }
  const repositoryCwd = state.kind === "starting" ? undefined : state.repositoryCwd
  const repository = readRoomRepository(repositoryCwd ?? state.cwd, userHomeDir())
  const place = {
    index: state.index,
    cwd: state.cwd,
    logPath: state.logPath,
    worktree: basename(state.cwd),
    ...(repository === undefined ? {} : { repository }),
    ...(repositoryCwd === undefined ? {} : { repositoryCwd }),
  }
  switch (state.kind) {
    case "preparing":
      return [{ ...place, kind: "starting", step: state.step }]
    case "starting":
      return [{ ...place, kind: "starting", step: "room" }]
    case "failed":
      return [
        {
          ...place,
          kind: "failed",
          reason: state.reason,
          ...(state.message === undefined ? {} : { message: state.message }),
        },
      ]
  }
}

/** 部屋1件ぶんの表示用の情報を組み立てる。ブランチ・リポジトリが取れないときは欄を空けるだけでマスは出す。 */
function buildRoom(location: InstanceLocation): Room {
  const repository = readRoomRepository(location.cwd, userHomeDir())
  return {
    port: location.port,
    name: roomName(location.port),
    url: location.url,
    cwd: location.cwd,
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
