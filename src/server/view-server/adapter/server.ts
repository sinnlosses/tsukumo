// ビューサーバ。
// ページ・アセット（`/assets` `/vendor` `/character`）の静的配信と、コピーを押したときに引く依頼の画像の原寸（`GET /prompt-image/<id>?t=<起動トークン>`）と、
// レポートの `image` の塊の画像（`GET /report-image/<toolUseId>/<path>?t=<起動トークン>`）と、
// 保存した最終レポートに写した画像（`GET /report-archive-image/<ID>/<ファイル名>?t=<起動トークン>`）を持つ。画像はどれも `<img src>` で読むので HTTP のまま。
// 読み取りの手続きは `/rpc` に載せるだけで、照合は `rpcGuard` のミドルウェアが見る。
// 端末からの頼み（`POST /resident`）は、ページの手続きと分けた1経路で受ける。
// フレームとコマンドが通る WebSocket は別の境界で、listen 済みのこのサーバに受け口を足す。
// Vite の開発サーバを差し込んだ起動では、経路の表に無い要求をそちらへ回す（`ViewUi` の `dev`）。
//
// 安全のための決まり:
//   - バインド先は `127.0.0.1` だけ（listen するのはここ）
//   - 起動トークン（起動ごとの乱数）は `/prompt-image`・`/report-image`・`/report-archive-image` と `/rpc` と `/resident` を守る。
//     ページ・同梱物・素材そのものは会話を含まないので、トークンは求めない。
//     画像の3つの経路はここの経路の表（`requiresToken`）が、`/rpc` は `rpcGuard` が、`/resident` はその行の受け手が見る。
//     同じ1つを WebSocket の upgrade も見る

import { randomBytes } from "node:crypto"
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import type { Server as NetServer } from "node:net"
import process from "node:process"

import { isPlainObject } from "remeda"

import { CHARACTER_ASSET_PATH_PREFIX } from "../../../shared/character-pack/character-asset.ts"
import { ITEM_ASSET_PATH_PREFIX } from "../../../shared/item/item-asset.ts"
import { REPORT_IMAGE_PATH_PREFIX } from "../../../shared/report/report-image.ts"
import { RPC_PATH } from "../../../shared/rpc.ts"
import { PROMPT_IMAGE_PATH_PREFIX } from "../../../shared/session-driver/prompt-image.ts"
import type { FoldedGearPreferences } from "../../../shared/session/gear-preference.ts"
import { REPORT_ARCHIVE_IMAGE_PATH_PREFIX } from "../../../shared/session/report-archive.ts"
import { BIND_HOST } from "../../../shared/view-server/bind-host.ts"
import { SESSION_TOKEN_QUERY_NAME } from "../../../shared/view-server/session-socket.ts"
import { VENDOR_PATH_PREFIX } from "../../../shared/view-server/vendor-asset.ts"
import { serveResidentRequest } from "../../resident/adapter/resident-route.ts"
import { type ReceiveResidentRequest, RESIDENT_PATH } from "../../resident/core/resident-request.ts"
import { isConnectionGranted } from "../core/connection-grant.ts"
import { createRpcHandler, type RpcDestination, serveRpc } from "./rpc-bridge.ts"
import { rpcContextOf } from "./rpc/rpc-guard.ts"
import type {
  FindArchivedReportImage,
  FindPromptImage,
  FindReportImage,
  RpcRouter,
  ServeCharacterAsset,
  ServeItemAsset,
  ViewUi,
} from "./server-port.ts"
import { createVendorAssetReader, type VendorAssetFile } from "./vendor-asset.ts"
import {
  ASSET_PATH_PREFIX,
  STYLE_SHEET_PATH,
  UI_SCRIPT_PATH,
  writeArchivedReportImage,
  writeBundledAsset,
  writeCharacterAsset,
  writeItemAsset,
  writeLayoutPage,
  writeNotFound,
  writePromptImage,
  writeReportImage,
  writeVendorAsset,
} from "./view-response.ts"

/**
 * 起動トークンを1つ作る。起動ごとに変わる。
 * 同じマシンの別プロセスが `127.0.0.1` を読めるという割り切りを塞ぐ。
 * 配信（`/prompt-image`・`/rpc`）と WebSocket の upgrade が同じ1つを見る。
 * トークン入りの URL は、所在のファイル（`writeInstanceLocation`）へ利用者だけが読める権限で書く。
 */
export function createStartupToken(): string {
  return randomBytes(24).toString("hex")
}

/** レイアウトページの URL パス。利用者が開くのはこの1本だけ。 */
export const LAYOUT_PATH = "/"

/** {@link startViewServer} が配るために要るもの一式。 */
export type ViewServerOptions = {
  /** いまのブラウザ側の配り方。動作中に `dev` から `bundle` へ替わりうるので、要求のたびに引く。 */
  readonly ui: () => ViewUi
  /** `/character/<pack>/<file>` の1件を配ってよい形にする。 */
  readonly serveCharacterAsset: ServeCharacterAsset
  /** `/item/<file>` の1件を配ってよい形にする。 */
  readonly serveItemAsset: ServeItemAsset
  /** `/prompt-image/<id>` に配る原寸の引き口（棚の `find`）。 */
  readonly findPromptImage: FindPromptImage
  /** `/report-image/<toolUseId>/<path>` に配る画像の引き口（棚の `find`）。 */
  readonly findReportImage: FindReportImage
  /** `/report-archive-image/<ID>/<ファイル名>` に配る画像の引き口（保存先の `findImage`）。 */
  readonly findArchivedReportImage: FindArchivedReportImage
  /** `/rpc` の読み取りを受けるセッションを番号から引く口。 */
  readonly sessions: RpcDestination["sessions"]
  /** セッションが1件も無いあいだの `/rpc` と、照合に落ちた要求に答えるルータ（{@link RpcRouter}）。 */
  readonly sessionlessRpcRouter: RpcRouter
  /** `POST /resident` の頼みの受け手。 */
  readonly receiveResidentRequest: ReceiveResidentRequest
  /** 起動トークン（{@link createStartupToken}）。会話の中身が写る画像の経路と `/rpc` と `/resident` はこれが合わないと受けない（`/ws` と同じ守り方）。 */
  readonly token: string
  /** 動作中（listen のあと）にサーバそのものが失敗したときに呼ぶ。stderr への1行は変えない。 */
  readonly onRuntimeError: (error: unknown) => void
  /** ページの HTML に焼く歯車の設定を読む。ページを配るたびに呼ぶので、開き直すと最新の値が乗る。 */
  readonly readGearPreferences: () => FoldedGearPreferences
}

export type ViewServer = {
  /** 待ち受けている HTTP サーバそのもの。`attachSessionSocket` を足すためだけに外へ出している。 */
  readonly httpServer: Server
  /** ページの URL。利用者が実際に開くのもこれ1つでよい。 */
  readonly layoutUrl: string
  /** 実際に待ち受けているポート（0 を渡したときは割り当てられた番号）。 */
  readonly port: number
  readonly close: () => Promise<void>
}

/** 待ち受けるもの。`inherited` は、前のサーバが `BIND_HOST` で待ち受けているハンドルを継ぐ。 */
export type ViewListenTarget =
  | { readonly kind: "port"; readonly port: number }
  | {
      readonly kind: "inherited"
      /** 解けたその場で待ち受ける。 */
      readonly takeListener: () => Promise<NetServer>
    }

/**
 * ビューサーバを起動する。`port` に 0 を渡すと空きポートが割り当てられる。
 * ポートが塞がっているときは reject する（起動時の前提不足なので、呼び出し側は即時終了する）。
 */
export async function startViewServer(
  target: ViewListenTarget,
  options: ViewServerOptions,
): Promise<ViewServer> {
  const rpcDestination: RpcDestination = {
    sessions: options.sessions,
    sessionlessHandler: createRpcHandler(options.sessionlessRpcRouter),
  }
  const readVendorAsset = createVendorAssetReader()
  const server = createServer((request, response) => {
    const path = (request.url ?? "/").split("?")[0] ?? "/"
    // 要求が届くのは listen のあとなので、割り当てられたポートはもう決まっている。
    const serverOrigin = originOf(boundPort(server.address(), requestedPort))
    respond(request, path, response, { options, rpcDestination, serverOrigin, readVendorAsset })
  })
  const requestedPort = target.kind === "port" ? target.port : 0
  const inheritedListener = target.kind === "inherited" ? await target.takeListener() : undefined

  return new Promise((resolve, reject) => {
    let listening = false

    server.on("error", (error) => {
      if (!listening) {
        reject(error)
        return
      }
      // 動作中の失敗で常駐プロセスを落とさない。
      process.stderr.write(`tsukumo: ビューサーバでエラーが起きた: ${error.message}\n`)
      options.onRuntimeError(error)
    })

    const onListening = (): void => {
      listening = true
      const listeningPort = boundPort(server.address(), requestedPort)

      resolve({
        httpServer: server,
        layoutUrl: `${originOf(listeningPort)}${LAYOUT_PATH}`,
        port: listeningPort,
        close: () =>
          new Promise((closed) => {
            server.closeAllConnections()
            server.close(() => closed())
          }),
      })
    }
    if (inheritedListener === undefined) {
      server.listen(requestedPort, BIND_HOST, onListening)
    } else {
      server.listen(inheritedListener, onListening)
    }
  })
}

/** 経路の一致のさせ方。完全一致（`exact`）か、接頭辞での一致（`prefix`）。 */
type RouteMatch =
  | { readonly kind: "exact"; readonly path: string }
  | { readonly kind: "prefix"; readonly prefix: string }

/** 受け手が使うもの一式（渡された口と、`/rpc` の要求を受ける先）。 */
type ViewServerRuntime = {
  readonly options: ViewServerOptions
  readonly rpcDestination: RpcDestination
  /** 自分のオリジン（`http://127.0.0.1:<port>`）。`/rpc` の `Origin` の照合に使う。 */
  readonly serverOrigin: string
  /** 同じプロセスのあいだ、読んだ vendor の素材を覚えている読み手。 */
  readonly readVendorAsset: (name: string) => VendorAssetFile | undefined
}

/** 1経路ぶんの受け手。接頭辞を剥がす・クエリを読むといった経路固有の下ごしらえもここで行う。 */
type ViewRouteHandler = (
  request: IncomingMessage,
  response: ServerResponse,
  path: string,
  runtime: ViewServerRuntime,
) => void

/** 経路の表の1行。`respond` はこの表を上から探すだけで、経路名・メソッド・トークン照合の要否はここに集める。 */
type ViewRoute = {
  readonly match: RouteMatch
  /** `"ANY"` は、いまの実装でメソッドを見ていない経路（`LAYOUT_PATH` だけ）のためだけにある。 */
  readonly method: "GET" | "POST" | "ANY"
  /** 書き込みを受ける経路は `false`（`Origin` も見る `isConnectionGranted` で、受け手の側が照合する）。 */
  readonly requiresToken: boolean
  readonly handle: ViewRouteHandler
}

const ROUTES = [
  {
    match: { kind: "exact", path: LAYOUT_PATH },
    method: "ANY",
    requiresToken: false,
    handle: (request, response, _path, { options }) =>
      writeLayoutPage(
        request.url ?? LAYOUT_PATH,
        response,
        options.ui(),
        options.readGearPreferences(),
      ),
  },
  {
    match: { kind: "exact", path: UI_SCRIPT_PATH },
    method: "GET",
    requiresToken: false,
    handle: (request, response, _path, { options }) =>
      writeBundledAsset(
        request,
        response,
        options.ui(),
        "text/javascript",
        (bundle) => bundle.uiScript,
      ),
  },
  {
    match: { kind: "exact", path: STYLE_SHEET_PATH },
    method: "GET",
    requiresToken: false,
    handle: (request, response, _path, { options }) =>
      writeBundledAsset(request, response, options.ui(), "text/css", (bundle) => bundle.styleSheet),
  },
  {
    match: { kind: "prefix", prefix: ASSET_PATH_PREFIX },
    method: "GET",
    requiresToken: false,
    handle: (request, response, path, { options }) =>
      writeBundledAsset(request, response, options.ui(), "text/javascript", (bundle) =>
        bundle.chunks.get(path.slice(ASSET_PATH_PREFIX.length)),
      ),
  },
  {
    match: { kind: "prefix", prefix: VENDOR_PATH_PREFIX },
    method: "GET",
    requiresToken: false,
    handle: (_request, response, path, { readVendorAsset }) =>
      writeVendorAsset(response, path.slice(VENDOR_PATH_PREFIX.length), readVendorAsset),
  },
  {
    match: { kind: "prefix", prefix: CHARACTER_ASSET_PATH_PREFIX },
    method: "GET",
    requiresToken: false,
    handle: (request, response, path, { options }) =>
      writeCharacterAsset(
        response,
        path.slice(CHARACTER_ASSET_PATH_PREFIX.length),
        queryValue(request, "v"),
        options.serveCharacterAsset,
      ),
  },
  {
    match: { kind: "prefix", prefix: ITEM_ASSET_PATH_PREFIX },
    method: "GET",
    requiresToken: false,
    handle: (request, response, path, { options }) =>
      writeItemAsset(
        response,
        path.slice(ITEM_ASSET_PATH_PREFIX.length),
        queryValue(request, "v"),
        options.serveItemAsset,
      ),
  },
  {
    match: { kind: "prefix", prefix: PROMPT_IMAGE_PATH_PREFIX },
    method: "GET",
    requiresToken: true,
    handle: (_request, response, path, { options }) =>
      writePromptImage(
        response,
        path.slice(PROMPT_IMAGE_PATH_PREFIX.length),
        options.findPromptImage,
      ),
  },
  {
    match: { kind: "prefix", prefix: REPORT_IMAGE_PATH_PREFIX },
    method: "GET",
    requiresToken: true,
    handle: (_request, response, path, { options }) =>
      writeReportImage(
        response,
        path.slice(REPORT_IMAGE_PATH_PREFIX.length),
        options.findReportImage,
      ),
  },
  {
    match: { kind: "prefix", prefix: REPORT_ARCHIVE_IMAGE_PATH_PREFIX },
    method: "GET",
    requiresToken: true,
    handle: (_request, response, path, { options }) =>
      writeArchivedReportImage(
        response,
        path.slice(REPORT_ARCHIVE_IMAGE_PATH_PREFIX.length),
        options.findArchivedReportImage,
      ),
  },
  {
    match: { kind: "prefix", prefix: `${RPC_PATH}/` },
    method: "POST",
    requiresToken: false,
    handle: (request, response, _path, { options, rpcDestination, serverOrigin }) =>
      serveRpc(request, response, {
        destination: rpcDestination,
        startupToken: options.token,
        serverOrigin,
      }),
  },
  {
    match: { kind: "exact", path: RESIDENT_PATH },
    method: "POST",
    requiresToken: false,
    handle: (request, response, _path, { options, serverOrigin }) => {
      if (
        !isConnectionGranted(rpcContextOf(request, { startupToken: options.token, serverOrigin }))
      ) {
        writeForbidden(response)
        return
      }
      serveResidentRequest(request, response, options.receiveResidentRequest).catch(() => {
        // 本文を送り終える前に相手が切った。答える相手がいない
        response.destroy()
      })
    },
  },
] as const satisfies readonly ViewRoute[]

function matchesRoute(match: RouteMatch, path: string): boolean {
  return match.kind === "exact" ? path === match.path : path.startsWith(match.prefix)
}

function findRoute(path: string, method?: string): ViewRoute | undefined {
  return ROUTES.find(
    (route) =>
      matchesRoute(route.match, path) && (route.method === "ANY" || route.method === method),
  )
}

function respond(
  request: IncomingMessage,
  path: string,
  response: ServerResponse,
  runtime: ViewServerRuntime,
): void {
  const route = findRoute(path, request.method)
  if (route === undefined) {
    const ui = runtime.options.ui()
    if (ui.kind === "dev") {
      ui.devServer.handle(request, response, () => writeNotFound(response))
      return
    }
    writeNotFound(response)
    return
  }

  if (route.requiresToken && !hasStartupToken(request, runtime.options.token)) {
    writeForbidden(response)
    return
  }

  route.handle(request, response, path, runtime)
}

function writeForbidden(response: ServerResponse): void {
  response.writeHead(403, { "content-type": "text/plain; charset=utf-8" })
  response.end("forbidden\n")
}

/** 起動トークン（`?t=<token>`）が合うか。経路の照合は呼び出し側が済ませている。 */
function hasStartupToken(request: IncomingMessage, token: string): boolean {
  return queryValue(request, SESSION_TOKEN_QUERY_NAME) === token
}

/** クエリ1つの値（無ければ undefined）。外来の `null` はここで畳む。 */
function queryValue(request: IncomingMessage, name: string): string | undefined {
  const url = new URL(request.url ?? "/", `http://${BIND_HOST}`)
  return url.searchParams.get(name) ?? undefined
}

function originOf(port: number): string {
  return `http://${BIND_HOST}:${String(port)}`
}

// listen 後のアドレスは、ポート 0 を渡したときに実際に割り当てられた番号を持つ。
function boundPort(address: unknown, fallback: number): number {
  return isPlainObject(address) && typeof address.port === "number" ? address.port : fallback
}
