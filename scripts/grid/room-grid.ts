// 動いている tsukumo が書いた所在から並べる部屋を選び、格子の HTML を組み立てる。
// 格子を配るサーバの要求の振り分け（鍵の照合と別れの合図の読み取り）もここに置く。
// 外の世界に触らない純粋な関数だけをここに置く（所在のファイル / ホスト / git / HTTP を
// 実際に扱うのは別の入口の道具）。
//
// 所在を書かない古いプロセスは並べない（起動トークンが取り戻せない）。

import type { InstanceLocation } from "../../src/server/view-server/adapter/instance-location-file.ts"
import { escapeHtml } from "../../src/shared/utils/escape-html.ts"
import { SESSION_TOKEN_QUERY_NAME } from "../../src/shared/view-server/session-socket.ts"

const ROOM_GRID_TITLE = "tsukumoの格子"

const ROOM_GRID_PATH = "/room-grid"

const ROOM_GRID_LEAVE_PATH = "/room-grid/leave"

const LOAD_QUERY_NAME = "load"

const HIDDEN_QUERY_NAME = "hidden"

/**
 * 格子のサーバへの要求の行き先。`leave` の `load` は 1 以上（読み込みの番号）、`hiddenForMs` は 0 以上の整数。
 * `forbidden` は鍵が合わない要求で、格子のページと別れの合図の両方に当たる。
 */
export type RoomGridRoute =
  | { readonly kind: "grid" }
  | { readonly kind: "leave"; readonly load: number; readonly hiddenForMs: number }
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
 * 生きている所在から並べる部屋をポートの昇順で選ぶ。`running` は疑似セッション（`driver` が `fake`）を落とす。
 * `spawned` は `pid` か `ppid` が子の pid のものだけ
 * （別の作業ツリーで起こすとチェックアウトへの委譲で孫が所在を書き、孫の親が子になる）。
 */
export function roomLocations(
  source: RoomSource,
  live: readonly InstanceLocation[],
): readonly InstanceLocation[] {
  return pickLocations(source, live).toSorted((a, b) => a.port - b.port)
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

/**
 * 格子のサーバへの要求を振り分ける。格子のページには全部の部屋の起動トークンが入るので、
 * `127.0.0.1` の他のページやプロセスから読まれないよう、鍵（`?t=`）が合わない要求は断る。
 * 別れの合図も鍵を先に照らし、番号が読めなくても鍵が違えば `forbidden` にする。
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
  return { kind: "not-found" }
}

/**
 * 各マスの iframe を描く仮の大きさ（16:9）。ビューは幅 760px 以下で狭い画面の並びに切り替わる
 * （docs/requirements.md「画面レイアウト」）ので、マスの実寸で描かせずにこの大きさで広い画面として描かせ、
 * マスの幅まで縮めて見せる。
 */
const ROOM_FRAME_WIDTH_PX = 1600
const ROOM_FRAME_HEIGHT_PX = 900

/** 「格子に戻る」が選ぶ、どのマスも広げない側のラジオボタン。 */
const ROOM_FOCUS_NONE_ID = "room-focus-none"

/**
 * 格子1枚ぶんの HTML。「拡大」「格子に戻る」は JS を使わず、同じ名前のラジオボタンの `<label>` で、
 * 選ばれたマスが `:has(:checked)` の CSS で全面に広がる。リンク（`#` への移動）にしない —
 * Orca はページ内の移動でもページを読み直しに行く（`file://` で開いていたときに実測）ので、拡大の
 * たびに部屋を拾い直すことになる。
 *
 * 「再読み込み」は同じ格子の URL（`reloadHref`。鍵込み）へのただのリンクで、読み込むたびにサーバが
 * 部屋を拾い直すので、ブラウザの再読み込みと同じ経路になる。広げたマスの上には出さない（格子に戻って
 * から押す）。ラジオボタンは `autocomplete="off"` にして、読み直したあとは必ず格子の並びに戻す
 * （部屋の顔ぶれが変わったあとに、ブラウザが前の選択を別のマスに当て直さないように）。
 *
 * JS は別れの合図の1つだけ。bfcache に入らずにページが捨てられるとき、`leaveHref`（鍵と読み込みの
 * 番号入り）に隠れていたミリ秒（見えていれば 0）を付けて `sendBeacon` で送る。読み込んだ時点で隠れて
 * いれば、その時刻から数える（裏で開かれて止められたページが 0 を送らないように）。
 */
export function buildRoomGridHtml(
  rooms: readonly Room[],
  page: { readonly reloadHref: string; readonly leaveHref: string },
): string {
  const cells =
    rooms.length === 0
      ? `<p class="room-grid-empty">並べる部屋が無い（所在を書いた動いている tsukumo が見つからなかった）</p>`
      : rooms.map((room) => roomCellHtml(room)).join("\n")
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>${escapeHtml(ROOM_GRID_TITLE)}</title>
<style>
  body { margin: 0; padding: 12px; background: #1c1c1c; color: #eee; font-family: sans-serif; }
  .room-grid-bar { display: flex; justify-content: flex-end; margin-bottom: 8px; }
  .room-grid-reload { padding: 2px 12px; border: 1px solid #777; border-radius: 999px; font-size: 12px; color: inherit; text-decoration: none; }
  .room-grid-reload:hover { background: #444; }
  .room-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(max(520px, calc((100% - var(--room-gap)) / 2)), 1fr)); gap: var(--room-gap); --room-gap: 12px; }
  .room { display: flex; flex-direction: column; border: 1px solid #555; min-width: 0; }
  .room h2 { display: flex; gap: 8px; align-items: center; margin: 0; padding: 6px 8px; font-size: 14px; background: #333; }
  .room-focus { display: none; }
  .room-title { flex: 1; min-width: 0; cursor: pointer; }
  .room-action { flex: none; padding: 2px 10px; border: 1px solid #777; border-radius: 999px; font-size: 12px; cursor: pointer; }
  .room-action:hover { background: #444; }
  .room-close { display: none; }
  .room-frame { container-type: inline-size; aspect-ratio: ${String(ROOM_FRAME_WIDTH_PX)} / ${String(ROOM_FRAME_HEIGHT_PX)}; overflow: hidden; }
  .room iframe { display: block; width: ${String(ROOM_FRAME_WIDTH_PX)}px; height: ${String(ROOM_FRAME_HEIGHT_PX)}px; border: 0; transform-origin: 0 0; scale: calc(100cqi / ${String(ROOM_FRAME_WIDTH_PX)}px); }
  .room:has(> .room-focus:checked) { position: fixed; inset: 0; z-index: 1; margin: 0; background: #1c1c1c; }
  .room:has(> .room-focus:checked) .room-expand { display: none; }
  .room:has(> .room-focus:checked) .room-close { display: inline; }
  .room:has(> .room-focus:checked) .room-frame { flex: 1; aspect-ratio: auto; }
  .room:has(> .room-focus:checked) iframe { width: 100%; height: 100%; scale: none; }
</style>
</head>
<body>
<input class="room-focus" type="radio" name="room-focus" id="${ROOM_FOCUS_NONE_ID}" autocomplete="off" checked>
<nav class="room-grid-bar"><a class="room-grid-reload" href="${escapeHtml(page.reloadHref)}">再読み込み</a></nav>
<div class="room-grid">
${cells}
</div>
<script>
  const leaveHref = ${JSON.stringify(page.leaveHref).replaceAll("<", "\\u003c")};
  let hiddenSince = document.visibilityState === "hidden" ? performance.now() : undefined;
  document.addEventListener("visibilitychange", () => {
    hiddenSince = document.visibilityState === "hidden" ? performance.now() : undefined;
  });
  addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    const leave = new URL(leaveHref, location.href);
    leave.searchParams.set("${HIDDEN_QUERY_NAME}", String(hiddenSince === undefined ? 0 : Math.round(performance.now() - hiddenSince)));
    navigator.sendBeacon(leave);
  });
</script>
</body>
</html>
`
}

/** 部屋1つぶんの `<section>`。見出しに部屋の名前・作業ツリー名・ブランチ・ポートを出す。 */
function roomCellHtml(room: Room): string {
  const focusId = `room-focus-${String(room.port)}`
  const heading = [room.name, room.worktree, room.branch, String(room.port)]
    .filter((part): part is string => part !== undefined)
    .join(" ・ ")
  return `<section class="room">
<input class="room-focus" type="radio" name="room-focus" id="${focusId}" autocomplete="off">
<h2><label class="room-title" for="${focusId}">${escapeHtml(heading)}</label><label class="room-action room-expand" for="${focusId}">拡大</label><label class="room-action room-close" for="${ROOM_FOCUS_NONE_ID}">格子に戻る</label></h2>
<div class="room-frame"><iframe src="${escapeHtml(room.url)}"></iframe></div>
</section>`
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
