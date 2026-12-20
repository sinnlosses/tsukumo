// 動いている tsukumo が書いた所在から並べる部屋を選び、格子を配るサーバの要求を振り分ける（鍵の照合と別れの合図・部屋のタブへの移動の読み取り）。
// 外の世界に触らない純粋な関数だけをここに置く（所在のファイル / ホスト / git / HTTP を
// 実際に扱うのは別の入口の道具）。
//
// 所在を書かない古いプロセスは並べない（起動トークンが取り戻せない）。

import type { BringViewToFrontResult, Host } from "../../src/server/host/core/host.ts"
import type { InstanceLocation } from "../../src/server/view-server/adapter/instance-location-file.ts"
import { SESSION_TOKEN_QUERY_NAME } from "../../src/shared/view-server/session-socket.ts"

const ROOM_GRID_PATH = "/room-grid"

const ROOM_GRID_LEAVE_PATH = "/room-grid/leave"

const ROOM_GRID_BRING_TO_FRONT_PATH = "/room-grid/bring-to-front"

const LOAD_QUERY_NAME = "load"

export const HIDDEN_QUERY_NAME = "hidden"

export const PORT_QUERY_NAME = "port"

/**
 * 格子のサーバへの要求の行き先。`leave` の `load` は 1 以上（読み込みの番号）、`hiddenForMs` は 0 以上の整数。
 * `bring-to-front` の `port` は 1 以上の整数で、タブを前に出す部屋を指す。
 * `forbidden` は鍵が合わない要求で、格子のページ・別れの合図・部屋のタブへの移動のどれにも当たる。
 */
export type RoomGridRoute =
  | { readonly kind: "grid" }
  | { readonly kind: "leave"; readonly load: number; readonly hiddenForMs: number }
  | { readonly kind: "bring-to-front"; readonly port: number }
  | { readonly kind: "forbidden" }
  | { readonly kind: "not-found" }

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

/** 格子の1マスに並べる部屋。 */
export type Room = {
  readonly port: number
  readonly name: string
  readonly url: string
  readonly worktree?: string
  readonly branch?: string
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

/** 部屋の並び（ポートの昇順）。格子の札と端末の一覧は、この並びの 1 始まりの位置を番号にする。 */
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

/** 読み込みの番号 `load` のページが送る別れの合図の、オリジンを除いた URL（パス + 鍵 + 番号）。 */
export function roomGridLeavePath(key: string, load: number): string {
  return `${ROOM_GRID_LEAVE_PATH}?${SESSION_TOKEN_QUERY_NAME}=${encodeURIComponent(key)}&${LOAD_QUERY_NAME}=${String(load)}`
}

/** 部屋のタブへの移動の、オリジンを除いた URL（パス + 鍵）。部屋の port はページが足す。 */
export function roomGridBringToFrontPath(key: string): string {
  return `${ROOM_GRID_BRING_TO_FRONT_PATH}?${SESSION_TOKEN_QUERY_NAME}=${encodeURIComponent(key)}`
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
 * 格子のサーバへの要求を振り分ける。格子のページには全部の部屋の起動トークンが入るので、
 * `127.0.0.1` の他のページやプロセスから読まれないよう、鍵（`?t=`）が合わない要求は断る。
 * 別れの合図と部屋のタブへの移動も鍵を先に照らし、番号や port が読めなくても鍵が違えば `forbidden` にする。
 */
export function routeRoomGridRequest(
  method: string,
  requestUrl: string,
  key: string,
): RoomGridRoute {
  let parsed: URL
  try {
    parsed = new URL(requestUrl, "http://127.0.0.1")
  } catch {
    return { kind: "not-found" }
  }
  const keyMatches = parsed.searchParams.get(SESSION_TOKEN_QUERY_NAME) === key
  if (method === "GET" && parsed.pathname === ROOM_GRID_PATH) {
    return keyMatches ? { kind: "grid" } : { kind: "forbidden" }
  }
  if (method === "POST" && parsed.pathname === ROOM_GRID_LEAVE_PATH) {
    if (!keyMatches) {
      return { kind: "forbidden" }
    }
    const load = readInteger(parsed.searchParams, LOAD_QUERY_NAME, 1)
    const hiddenForMs = readInteger(parsed.searchParams, HIDDEN_QUERY_NAME, 0)
    return load === undefined || hiddenForMs === undefined
      ? { kind: "not-found" }
      : { kind: "leave", load, hiddenForMs }
  }
  if (method === "POST" && parsed.pathname === ROOM_GRID_BRING_TO_FRONT_PATH) {
    if (!keyMatches) {
      return { kind: "forbidden" }
    }
    const port = readInteger(parsed.searchParams, PORT_QUERY_NAME, 1)
    return port === undefined ? { kind: "not-found" } : { kind: "bring-to-front", port }
  }
  return { kind: "not-found" }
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
