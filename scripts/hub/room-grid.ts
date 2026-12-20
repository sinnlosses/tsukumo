// 部屋の形と並びの順を持ち、ハブのサーバへの要求を振り分ける（口ごとの鍵と送り手の照合と、部屋のタブへの移動の読み取り）。
// 外の世界に触らない純粋な関数だけをここに置く（所在のファイル / ホスト / git / HTTP を
// 実際に扱うのは別の入口の道具）。
//
// 所在を書かない古いプロセスは並べない（起動トークンが取り戻せない）。

import { entries } from "remeda"

import type { BringViewToFrontResult } from "../../src/server/host/core/host.ts"
import type { InstanceLocation } from "../../src/server/view-server/adapter/instance-location-file.ts"
import { SESSION_TOKEN_QUERY_NAME } from "../../src/shared/view-server/session-socket.ts"

const ROOM_GRID_PATH = "/room-grid"

const ROOM_GRID_BRING_TO_FRONT_PATH = "/room-grid/bring-to-front"

const ROOM_GRID_REOPEN_PATH = "/room-grid/reopen"

const ROOM_GRID_STOP_ALL_PATH = "/room-grid/stop-all"

export const PORT_QUERY_NAME = "port"

export const CHILD_QUERY_NAME = "child"

/** ハブが起こした子1つを宛先にする部屋の操作。宛先は子の番号だけなので、外の部屋を指せない。 */
type ChildRouteKind = "stop-room" | "restart-room" | "open-room-log"

/**
 * ハブのサーバへの要求の行き先。
 * `bring-to-front` の `port` は 1 以上の整数で、タブを前に出す部屋を指す。
 * `reopen` は打ち直したハブからの頼み。`stop-all` はページからの「全部止めて終わる」。
 * `worktree-states` は並べている作業ツリーの様子を読んで返す（宛先はサーバが決め、要求からパスを受けない）。
 * `add-room` は部屋の追加、`create-worktree` は作業ツリーを作ってそこで部屋を起こす頼み、
 * `inspect-worktree`・`remove-worktree` は作業ツリーを消す前の検査と削除（パスは git の作業ツリーの一覧と照らす）、
 * `ChildRouteKind` の `child` は 1 以上の子の番号、`revision` は子の今の版。
 * `forbidden` は鍵か送り手が口の守りに合わない要求。
 */
export type RoomGridRoute =
  | { readonly kind: "grid" }
  | { readonly kind: "bring-to-front"; readonly port: number }
  | { readonly kind: "reopen" }
  | { readonly kind: "stop-all" }
  | { readonly kind: "add-room" }
  | { readonly kind: "create-worktree" }
  | { readonly kind: "inspect-worktree" }
  | { readonly kind: "remove-worktree" }
  | { readonly kind: ChildRouteKind; readonly child: number }
  | { readonly kind: "revision" }
  | { readonly kind: "worktree-states" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "not-found" }

/**
 * 口1つの守り。鍵（`?t=`）はどの口でも照らす。
 * `POST` の口は送り手も必ず照らす: `page` は `Origin` がハブ自身のオリジンの要求（ハブのページの `fetch`）、
 * `remote` は `Origin` の無い要求（打ち直したハブ。ブラウザの `POST` は `Origin` を付けるので、ページからは届かない）。
 */
type HubRouteRule =
  | { readonly method: "GET"; readonly path: string; readonly sender: "key" }
  | { readonly method: "POST"; readonly path: string; readonly sender: "page" | "remote" }

const HUB_ROUTES = {
  grid: { method: "GET", path: ROOM_GRID_PATH, sender: "key" },
  "bring-to-front": { method: "POST", path: ROOM_GRID_BRING_TO_FRONT_PATH, sender: "page" },
  reopen: { method: "POST", path: ROOM_GRID_REOPEN_PATH, sender: "remote" },
  "stop-all": { method: "POST", path: ROOM_GRID_STOP_ALL_PATH, sender: "page" },
  "add-room": { method: "POST", path: "/room-grid/add", sender: "page" },
  "create-worktree": { method: "POST", path: "/room-grid/worktree-create", sender: "page" },
  "inspect-worktree": { method: "POST", path: "/room-grid/worktree-inspect", sender: "page" },
  "remove-worktree": { method: "POST", path: "/room-grid/worktree-remove", sender: "page" },
  "stop-room": { method: "POST", path: "/room-grid/stop", sender: "page" },
  "restart-room": { method: "POST", path: "/room-grid/restart", sender: "page" },
  "open-room-log": { method: "POST", path: "/room-grid/log", sender: "page" },
  revision: { method: "GET", path: "/room-grid/revision", sender: "key" },
  "worktree-states": { method: "GET", path: "/room-grid/worktree-states", sender: "key" },
} as const satisfies Record<Exclude<RoomGridRoute["kind"], "forbidden" | "not-found">, HubRouteRule>

type HubRouteKind = keyof typeof HUB_ROUTES

/** `forbidden` は `Origin` があってハブ自身のオリジンでない（`null` の字を含む）。 */
type HubSender = "page" | "remote" | "forbidden"

/** 部屋の cwd が属するリポジトリ。`name` は根のディレクトリ名、`path` は根の絶対パスのホームを `~` にした字。 */
export type RoomRepository = {
  readonly name: string
  readonly path: string
}

/** 格子の1マスに並べる部屋。`cwd` は所在を書いたプロセスの cwd。`repository` が無い部屋は git の外（読めなかった部屋を含む）。 */
export type Room = {
  readonly port: number
  readonly name: string
  readonly url: string
  readonly cwd: string
  readonly worktree?: string
  readonly branch?: string
  readonly repository?: RoomRepository
}

/** 所在の並び（ポートの昇順）。番号はこの並びの位置でなく `groupRooms` の並びで振る。 */
export function compareRoomOrder(a: InstanceLocation, b: InstanceLocation): number {
  return a.port - b.port
}

/** 口 `kind` の、オリジンを除いた URL（パス + 鍵）。鍵のクエリ名は部屋の起動トークン（`?t=`）に揃える。子の番号などはページが足す。 */
export function hubRoutePath(kind: HubRouteKind, key: string): string {
  return `${HUB_ROUTES[kind].path}?${SESSION_TOKEN_QUERY_NAME}=${encodeURIComponent(key)}`
}

/** 格子のページの URL（パス + 鍵）。タブを開く URL にも、ページ内の再読み込みのリンクにも使う。 */
export function roomGridPath(key: string): string {
  return hubRoutePath("grid", key)
}

/** 部屋のタブへの移動の URL（パス + 鍵）。部屋の port はページが足す。 */
export function roomGridBringToFrontPath(key: string): string {
  return hubRoutePath("bring-to-front", key)
}

/** 打ち直したハブが頼む口の URL（パス + 鍵）。 */
export function roomGridReopenPath(key: string): string {
  return hubRoutePath("reopen", key)
}

/** 「全部止めて終わる」の URL（パス + 鍵）。 */
export function roomGridStopAllPath(key: string): string {
  return hubRoutePath("stop-all", key)
}

/**
 * 部屋のタブへの移動の結果を、格子のページへ返す状態コードと本文にする。本文はページがそのマスにそのまま出す。
 * `room-missing` は要求の port の部屋がもう所在に無い。
 */
export function roomBringToFrontReply(
  outcome: BringViewToFrontResult | { readonly kind: "room-missing" },
): {
  readonly status: number
  readonly body: string
} {
  switch (outcome.kind) {
    case "ok":
      return { status: 200, body: "前に出した" }
    case "missing":
      return { status: 404, body: "タブが見つからない" }
    case "room-missing":
      return { status: 404, body: "部屋が見つからない（再読み込みで並べ直す）" }
    case "failed":
      return { status: 502, body: `タブへ移れなかった: ${outcome.reason}` }
  }
}

/**
 * ハブのサーバへの要求を `HUB_ROUTES` で振り分ける。格子のページには全部の部屋の起動トークンが入るので、
 * `127.0.0.1` の他のページやプロセスから読まれないよう、鍵（`?t=`）が合わない要求は断る。
 * 鍵 → 送り手 → クエリの順に照らし、送り手やクエリが読めなくても鍵が違えば `forbidden` にする。
 * `origin` は要求の `Origin` ヘッダ（無ければ省く）、`hub.origin` はハブ自身のオリジン。
 */
export function routeRoomGridRequest(
  request: { readonly method: string; readonly url: string; readonly origin?: string },
  hub: { readonly key: string; readonly origin: string },
): RoomGridRoute {
  const parsed = URL.parse(request.url, "http://127.0.0.1")
  const matched = entries(HUB_ROUTES).find(
    ([, rule]) => rule.method === request.method && rule.path === parsed?.pathname,
  )
  if (parsed === null || matched === undefined) {
    return { kind: "not-found" }
  }
  const [kind, rule] = matched
  if (
    parsed.searchParams.get(SESSION_TOKEN_QUERY_NAME) !== hub.key ||
    (rule.sender !== "key" && rule.sender !== hubRequestSender(hub.origin, request.origin))
  ) {
    return { kind: "forbidden" }
  }
  switch (kind) {
    case "grid":
    case "reopen":
    case "stop-all":
    case "add-room":
    case "create-worktree":
    case "inspect-worktree":
    case "remove-worktree":
    case "revision":
    case "worktree-states":
      return { kind }
    case "bring-to-front": {
      const port = readInteger(parsed.searchParams, PORT_QUERY_NAME, 1)
      return port === undefined ? { kind: "not-found" } : { kind, port }
    }
    case "stop-room":
    case "restart-room":
    case "open-room-log": {
      const child = readInteger(parsed.searchParams, CHILD_QUERY_NAME, 1)
      return child === undefined ? { kind: "not-found" } : { kind, child }
    }
  }
}

function hubRequestSender(hubOrigin: string, origin?: string): HubSender {
  if (origin === undefined) {
    return "remote"
  }
  return origin === hubOrigin ? "page" : "forbidden"
}

/** クエリ `name` の値を `min` 以上の 10 進の整数として読む。無い・読めなければ undefined。 */
function readInteger(params: URLSearchParams, name: string, min: number): number | undefined {
  const value = params.get(name) ?? ""
  if (!/^\d+$/u.test(value)) {
    return undefined
  }
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= min ? parsed : undefined
}
