// 部屋（tsukumo のビュー）を、iframe で格子に並べた1枚の HTML にしていまのホスト（tsukumo と同じ設定で選ぶ）のタブで開く。
// 並べるのは所在のファイルを書いた動いている tsukumo だけ。
//
// 使い方: tsukumo-grid [N]
// N を省くと、動いている部屋を並べるだけで、何も起こさず何も止めない。
// N を渡すと、打った cwd で tsukumo を N 個子として起こし、その子の部屋だけを並べ、格子が終わるときに子もまとめて止める。
// N を省いた格子では、ホストが orca か cmux ならマスから部屋の実際のタブへ移れる（子は自分のタブを持たない）。
//
// 格子のページを開いているあいだ常駐する。127.0.0.1 の空きポート（OS に選ばせるので、tsukumo の
// 探索範囲には入らない）で格子を配る小さな HTTP サーバになり、格子のページを読み込むたびに
// 部屋を拾い直して組み立て直す（ブラウザの再読み込みも、ページ内の「再読み込み」も同じ経路）。
// 格子のページには全部の部屋の起動トークンが入るので、HTML も起動トークンもメモリだけに置いて
// ディスクには書かず、格子のサーバ用の乱数の鍵（`?t=`）が付いていない要求は断る。
//
// 終わるのは、開いた格子のページのすべてが別れの合図を送ってから猶予のうちに次の読み込みが来なかったとき、
// ホストに問うた格子のタブが2回続けて無いと分かったとき（ブラウザ・none は問えない）と Ctrl-C。
// 合図の無い切断（タブの破棄・ホストがページを止めた・スリープ）では終わらない。自分が起こしていない tsukumo の
// プロセスは変えない。

import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http"
import { basename } from "node:path"
import process from "node:process"
import { setTimeout as delay } from "node:timers/promises"

import { roomName } from "../../src/browser/components/frame/screen-nav/domain/room.ts"
import { errorMessage } from "../../src/browser/utils/error-message.ts"
import { readConfig } from "../../src/server/core/config.ts"
import type { Host, ShowViewResult, ViewPresence } from "../../src/server/host/core/host.ts"
import {
  defaultInstanceLocationDir,
  type InstanceLocation,
} from "../../src/server/view-server/adapter/instance-location-file.ts"
import { createStartupToken } from "../../src/server/view-server/adapter/server.ts"
import { createHost } from "../../src/wiring/host.ts"
import { readServingInstanceLocations } from "../shared/live-instance-location.ts"
import { run } from "../shared/port-listener.ts"
import { formatRoomList, parseGridArguments, settleStarts } from "./grid-launch.ts"
import {
  foldGridPresence,
  foldViewPresence,
  type GridPageEvent,
  type GridPresence,
  INITIAL_GRID_PRESENCE,
  INITIAL_VIEW_WATCH,
  type ViewWatch,
} from "./grid-presence.ts"
import { buildRoomGridHtml } from "./room-grid-page.ts"
import {
  roomBringToFrontOf,
  roomBringToFrontReply,
  roomGridBringToFrontPath,
  roomGridLeavePath,
  roomGridPath,
  roomLocations,
  type RoomSource,
  routeRoomGridRequest,
  type Room,
} from "./room-grid.ts"
import { launchGridChildren, prepareGridLogDir } from "./spawn-children.ts"

/** 格子のサーバを待ち受けさせるホスト。tsukumo のビューサーバと同じく外からは届かせない。 */
const BIND_HOST = "127.0.0.1"

/** 別れの合図からの猶予が過ぎたかを見に行く間隔。 */
const TICK_INTERVAL_MS = 1_000

/** 格子のタブがまだあるかをホストに問う間隔。 */
const CHECK_SHOWN_INTERVAL_MS = 3_000

/** 格子のサーバが要求に答えるのに要るもの。`record` は事象を畳んだあとの状態を返す。 */
type GridPage = {
  readonly key: string
  readonly source: RoomSource
  readonly host: Host
  readonly record: (event: GridPageEvent) => GridPresence
}

await main()

async function main(): Promise<void> {
  const args = parseGridArguments(process.argv.slice(2))
  if (args.kind === "usage") {
    process.stderr.write(args.message)
    process.exit(2)
  }
  const config = readConfig(process.env)
  const host = createHost(config.host, config.cmuxWorkspaceId)
  const key = createStartupToken()
  let source: RoomSource = { kind: "running" }
  let stopChildren: () => Promise<void> = noChildrenToStop
  let presence: GridPresence = INITIAL_GRID_PRESENCE
  let shown: ShowViewResult | undefined
  let stopping = false

  const server = createServer((request, response) => {
    // 要求1件の失敗で常駐プロセスを落とさない。受け止めるのはここ1箇所。
    respond(request, response, { key, source, host, record } satisfies GridPage).catch(
      (error: unknown) => {
        process.stderr.write(`格子の要求に答えられなかった: ${errorMessage(error)}\n`)
        if (!response.headersSent) {
          writeText(response, 500, "格子の要求に答えられなかった\n")
        }
      },
    )
  })
  const tick = setInterval(() => {
    record({ kind: "tick", at: Temporal.Now.instant().epochMilliseconds })
  }, TICK_INTERVAL_MS)

  function record(event: GridPageEvent): GridPresence {
    const folded = foldGridPresence(presence, event)
    presence = folded.presence
    if (folded.closed) {
      process.stdout.write("格子のページが閉じられたので終わる\n")
      void stop({ closeView: false })
    }
    return presence
  }

  /** 何度呼んでも、止める処理は最初の1回だけ走る。 */
  async function stop(options: { readonly closeView: boolean }): Promise<void> {
    if (stopping) {
      return
    }
    stopping = true
    clearInterval(tick)
    if (options.closeView && shown?.kind === "ok") {
      const closed = await shown.close()
      if (closed.kind === "failed") {
        process.stderr.write(`格子のタブを閉じられなかった: ${closed.reason}\n`)
      }
    }
    server.closeAllConnections()
    server.close()
    await stopChildren()
  }

  /**
   * 止めるまで、間を置いて格子のタブの有無をホストに1回ずつ問う。前の問い合わせが返るまで次を問わない。
   * 待ちはプロセスを引き留めないので、止めたあとに抜けるのを待たずに終われる。
   */
  async function watchView(checkShown: () => Promise<ViewPresence>): Promise<void> {
    let watch: ViewWatch = INITIAL_VIEW_WATCH
    while (!stopping) {
      await delay(CHECK_SHOWN_INTERVAL_MS, undefined, { ref: false })
      if (stopping) {
        return
      }
      const answer = await checkShown()
      if (stopping) {
        return
      }
      if (answer.kind === "failed") {
        process.stderr.write(`格子のタブの有無を問えなかった: ${answer.reason}\n`)
      }
      const folded = foldViewPresence(watch, answer)
      watch = folded.watch
      if (folded.closed) {
        process.stdout.write("格子のタブが閉じられたので終わる\n")
        void stop({ closeView: false })
        return
      }
    }
  }

  const port = await listen(server)
  // 子を起こす前に受ける。待ちのあいだに格子だけが終わると、起こした子が残る。
  // 1回目は片付けてから終わり、片付けが詰まっても2回目の Ctrl-C は既定どおりすぐ終わる。
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(signal, () => {
      void stop({ closeView: true })
    })
  }
  let roomList = ""
  if (args.kind === "spawn") {
    const children = launchGridChildren(args.count, prepareGridLogDir())
    stopChildren = children.stop
    const outcome = settleStarts(await children.settled)
    if (stopping) {
      return
    }
    roomList = formatRoomList(outcome)
    if (outcome.kind === "abort") {
      process.stdout.write(roomList)
      process.stderr.write("どの tsukumo も起きなかったので、格子を開かずに終わる\n")
      await stop({ closeView: false })
      process.exit(1)
    }
    source = { kind: "spawned", children: outcome.located.map((start) => start.child) }
  }
  const url = `http://${BIND_HOST}:${String(port)}${roomGridPath(key)}`
  process.stdout.write(`格子の URL: ${url}\n${roomList}`)
  shown = await host.showView(url)
  if (shown.kind === "failed") {
    process.stderr.write(`格子のタブを開けなかった: ${shown.reason}\n`)
  } else if (shown.checkShown !== undefined) {
    void watchView(shown.checkShown)
  }
  process.stdout.write("再読み込みで並べ直す。格子のタブを閉じるか Ctrl-C で終わる\n")
}

function noChildrenToStop(): Promise<void> {
  return Promise.resolve()
}

/** OS に空きポートを選ばせて待ち受け、そのポート番号を返す。待ち受けられなければ即時終了。 */
function listen(server: Server): Promise<number> {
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

/**
 * 格子のサーバへの要求1件に答える。格子のページは読み込むたびに部屋を拾い直して組み立てる。
 * 部屋のタブへの移動は、ページから port だけを受けて所在を読み直し、その部屋の URL と cwd をホストに渡す。
 */
async function respond(
  request: IncomingMessage,
  response: ServerResponse,
  page: GridPage,
): Promise<void> {
  const route = routeRoomGridRequest(request.method ?? "", request.url ?? "/", page.key)
  const bringViewToFront = roomBringToFrontOf(page.source, page.host)
  switch (route.kind) {
    case "not-found":
      writeText(response, 404, "not found\n")
      return
    case "forbidden":
      writeText(response, 403, "forbidden\n")
      return
    case "leave":
      page.record({
        kind: "left",
        load: route.load,
        hiddenForMs: route.hiddenForMs,
        at: Temporal.Now.instant().epochMilliseconds,
      })
      response.writeHead(204, { "cache-control": "no-store" })
      response.end()
      return
    case "bring-to-front": {
      if (bringViewToFront === undefined) {
        writeText(response, 404, "not found\n")
        return
      }
      const room = roomLocations(
        page.source,
        readServingInstanceLocations(defaultInstanceLocationDir()),
      ).find((location) => location.port === route.port)
      const reply = roomBringToFrontReply(
        room === undefined
          ? { kind: "room-missing" }
          : await bringViewToFront({ url: room.url, cwd: room.cwd }),
      )
      writeText(response, reply.status, reply.body)
      return
    }
    case "grid": {
      const { latestLoad } = page.record({ kind: "loaded" })
      response.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
      })
      response.end(
        buildRoomGridHtml(scanRooms(page.source), {
          reloadHref: roomGridPath(page.key),
          leaveHref: roomGridLeavePath(page.key, latestLoad),
          ...(bringViewToFront === undefined
            ? {}
            : { bringToFrontHref: roomGridBringToFrontPath(page.key) }),
        }),
      )
      return
    }
  }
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
  return roomLocations(source, readServingInstanceLocations(defaultInstanceLocationDir())).map(
    (location) => buildRoom(location),
  )
}

/** 部屋1件ぶんの表示用の情報を組み立てる。ブランチが取れないときは欄を空けるだけでマスは出す。 */
function buildRoom(location: InstanceLocation): Room {
  return {
    port: location.port,
    name: roomName(location.port),
    url: location.url,
    worktree: basename(location.cwd),
    branch: gitBranch(location.cwd),
  }
}

/** その cwd で `git branch --show-current` を引く。取れない・detached HEAD なら undefined。 */
function gitBranch(cwd: string): string | undefined {
  const branch = run("git", ["-C", cwd, "branch", "--show-current"]).trim()
  return branch === "" ? undefined : branch
}
