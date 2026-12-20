// 動いている tsukumo が書いた所在から並べる部屋を選び、ハブのサーバへの要求を振り分ける（口ごとの鍵と送り手の照合と、部屋のタブへの移動の読み取り）。
// 外の世界に触らない純粋な関数だけをここに置く（所在のファイル / ホスト / git / HTTP を
// 実際に扱うのは別の入口の道具）。
//
// 所在を書かない古いプロセスは並べない（起動トークンが取り戻せない）。

import { entries } from "remeda"

import type { BringViewToFrontResult, Host } from "../../src/server/host/core/host.ts"
import type { InstanceLocation } from "../../src/server/view-server/adapter/instance-location-file.ts"
import { SESSION_TOKEN_QUERY_NAME } from "../../src/shared/view-server/session-socket.ts"

const ROOM_GRID_PATH = "/room-grid"

const ROOM_GRID_BRING_TO_FRONT_PATH = "/room-grid/bring-to-front"

const ROOM_GRID_REOPEN_PATH = "/room-grid/reopen"

const ROOM_GRID_STOP_ALL_PATH = "/room-grid/stop-all"

export const PORT_QUERY_NAME = "port"

/**
 * ハブのサーバへの要求の行き先。
 * `bring-to-front` の `port` は 1 以上の整数で、タブを前に出す部屋を指す。
 * `reopen` は打ち直したハブからの頼み。`stop-all` はページからの「全部止めて終わる」。
 * `forbidden` は鍵か送り手が口の守りに合わない要求。
 */
export type RoomGridRoute =
  | { readonly kind: "grid" }
  | { readonly kind: "bring-to-front"; readonly port: number }
  | { readonly kind: "reopen" }
  | { readonly kind: "stop-all" }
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
} as const satisfies Record<Exclude<RoomGridRoute["kind"], "forbidden" | "not-found">, HubRouteRule>

/** `forbidden` は `Origin` があってハブ自身のオリジンでない（`null` の字を含む）。 */
type HubSender = "page" | "remote" | "forbidden"

/** 格子が起こした子1つ。 */
export type GridChild = {
  readonly index: number
  readonly pid: number
  readonly logPath: string
}

/** 部屋の出どころ。止める相手（子）を持てるのは `spawned` だけ。 */
export type RoomSource =
  | { readonly kind: "running" }
  | { readonly kind: "spawned"; readonly children: readonly GridChild[] }

/** 部屋の cwd が属するリポジトリ。`name` は根のディレクトリ名、`path` は根の絶対パスのホームを `~` にした字。 */
export type RoomRepository = {
  readonly name: string
  readonly path: string
}

/** 格子の1マスに並べる部屋。`repository` が無い部屋は git の外（読めなかった部屋を含む）。 */
export type Room = {
  readonly port: number
  readonly name: string
  readonly url: string
  readonly worktree?: string
  readonly branch?: string
  readonly repository?: RoomRepository
}

/**
 * 生きている所在から並べる部屋を `compareRoomOrder` の順で選ぶ。`running` は疑似セッション（`driver` が `fake`）を落とす。
 * `spawned` は `pid` か `ppid` が子の pid のものだけ
 * （別の作業ツリーで起こすとチェックアウトへの委譲で孫が所在を書き、孫の親が子になる）。
 */
export function roomLocations(
  source: RoomSource,
  live: readonly InstanceLocation[],
): readonly InstanceLocation[] {
  return pickLocations(source, live).toSorted(compareRoomOrder)
}

/** 所在の並び（ポートの昇順）。番号はこの並びの位置でなく `groupRooms` の並びで振る。 */
export function compareRoomOrder(a: InstanceLocation, b: InstanceLocation): number {
  return a.port - b.port
}

/**
 * 格子のページの、オリジンを除いた URL（パス + 鍵）。タブを開く URL にも、ページ内の再読み込みの
 * リンクにも使う。鍵のクエリ名は部屋の起動トークン（`?t=`）に揃える。
 */
export function roomGridPath(key: string): string {
  return `${ROOM_GRID_PATH}?${SESSION_TOKEN_QUERY_NAME}=${encodeURIComponent(key)}`
}

/** 部屋のタブへの移動の、オリジンを除いた URL（パス + 鍵）。部屋の port はページが足す。 */
export function roomGridBringToFrontPath(key: string): string {
  return `${ROOM_GRID_BRING_TO_FRONT_PATH}?${SESSION_TOKEN_QUERY_NAME}=${encodeURIComponent(key)}`
}

/** 打ち直したハブが頼む口の、オリジンを除いた URL（パス + 鍵）。 */
export function roomGridReopenPath(key: string): string {
  return `${ROOM_GRID_REOPEN_PATH}?${SESSION_TOKEN_QUERY_NAME}=${encodeURIComponent(key)}`
}

/** 「全部止めて終わる」の、オリジンを除いた URL（パス + 鍵）。 */
export function roomGridStopAllPath(key: string): string {
  return `${ROOM_GRID_STOP_ALL_PATH}?${SESSION_TOKEN_QUERY_NAME}=${encodeURIComponent(key)}`
}

/**
 * 格子のマスから部屋のタブを前に出す操作。ページにボタンを出すかと、サーバが要求を受けるかの両方をこれで決める。
 * `spawned` の子は自分のタブを持たずに起きる（`TSUKUMO_OPEN_VIEW=0`）ので、ホストが操作を持っていても無い。
 */
export function roomBringToFrontOf(
  source: RoomSource,
  host: Pick<Host, "bringViewToFront">,
): Host["bringViewToFront"] {
  switch (source.kind) {
    case "running":
      return host.bringViewToFront
    case "spawned":
      return undefined
  }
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
      return { kind }
    case "bring-to-front": {
      const port = readInteger(parsed.searchParams, PORT_QUERY_NAME, 1)
      return port === undefined ? { kind: "not-found" } : { kind, port }
    }
  }
}

function hubRequestSender(hubOrigin: string, origin?: string): HubSender {
  if (origin === undefined) {
    return "remote"
  }
  return origin === hubOrigin ? "page" : "forbidden"
}

function pickLocations(
  source: RoomSource,
  live: readonly InstanceLocation[],
): readonly InstanceLocation[] {
  switch (source.kind) {
    case "running":
      return live.filter((location) => location.driver !== "fake")
    case "spawned": {
      const childPids = new Set(source.children.map((child) => child.pid))
      return live.filter(
        (location) =>
          childPids.has(location.pid) ||
          (location.ppid !== undefined && childPids.has(location.ppid)),
      )
    }
  }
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
