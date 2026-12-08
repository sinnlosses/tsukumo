// 動いている tsukumo が書いた所在から並べる部屋を選び、格子の HTML を組み立てる。
// 格子を配るサーバの要求の振り分け（鍵の照合と別れの合図の読み取り）もここに置く。
// 外の世界に触らない純粋な関数だけをここに置く（所在のファイル / ホスト / git / HTTP を
// 実際に扱うのは別の入口の道具）。
//
// 所在を書かない古いプロセスは並べない（起動トークンが取り戻せない）。

import { ROOM_STATUS_MARKS } from "../../src/browser/components/page/conversation/domain/room-status.ts"
import {
  GRID_KEY_MESSAGE_KIND,
  GRID_ROOM_READY_MESSAGE_KIND,
  GRID_ROOM_STATUS_MESSAGE_KIND,
  GRID_TOGGLE_MESSAGE_KIND,
  OPTION_DOUBLE_TAP_MS,
  type RoomStatus,
} from "../../src/browser/lib/grid-key.ts"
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

/** 広げていないあいだにこの語から `ENDED_ROOM_STATUSES` の語へ替わった部屋だけ、終わった語を出す。 */
const OPEN_ROOM_STATUSES = ["awaiting-answer", "working"] as const satisfies readonly RoomStatus[]

/** 広げていないあいだに替わったときだけ出し、広げたら外す語。 */
const ENDED_ROOM_STATUSES = ["done", "stopped"] as const satisfies readonly RoomStatus[]

/**
 * 格子1枚ぶんの HTML。「拡大」「格子に戻る」は同じ名前のラジオボタンの `<label>` で、
 * 選ばれたマスが `:has(:checked)` の CSS で全面に広がる。リンク（`#` への移動）にしない —
 * Orca はページ内の移動でもページを読み直しに行く（`file://` で開いていたときに実測）ので、拡大の
 * たびに部屋を拾い直すことになる。
 *
 * 部屋には並びの順に 1 始まりの番号を振り、上端に浮かぶコントローラーに番号の札を並べる。
 * ⌃⌥ と数字（`gridKeyDigit`）でその番号の部屋を広げ、広げている番号をもう一度押すか ⌃⌥0 で格子に戻す。
 * ⌥ の2度押し（`readOptionDoubleTap`）は格子と直前に広げた部屋（無ければ 1 番）を行き来する。
 * 格子を出しているあいだは修飾キーなしの 1〜9 でも広げる。そのため格子に戻すときはフォーカスを格子のページへ移す。
 * 部屋の中で打ったキーは部屋の側が `GRID_KEY_MESSAGE_KIND`・`GRID_TOGGLE_MESSAGE_KIND` のメッセージで渡してくるので、
 * 送り主が自分の iframe のものだけを受ける。広げた部屋へはフォーカスを移し、そのまま打てるようにする。
 * ただし `GRID_ROOM_READY_MESSAGE_KIND` を送ってこない部屋（中継を持たない古い tsukumo）へは移さず、
 * 格子のページに残す。その札は枠を破線にする。
 * 部屋が `GRID_ROOM_STATUS_MESSAGE_KIND` で渡す状態の語は、マスの頭の番号の後ろに語、番号の札に記号（`ROOM_STATUS_MARKS`）で出す。
 * 完了・止めたは、その部屋を広げていないあいだに作業中か答え待ちから替わったときだけ出し、広げたら外す。
 * 同じ語が届き直しても何も変えない（部屋の読み直しで印を消さない）。
 * コントローラーは左端のつまみでドラッグして動かせ、置いた位置は localStorage に覚える。
 *
 * 「再読み込み」は同じ格子の URL（`reloadHref`。鍵込み）へのただのリンクで、読み込むたびにサーバが
 * 部屋を拾い直すので、ブラウザの再読み込みと同じ経路になる。広げているあいだは出さない（格子に戻って
 * から押す）。ラジオボタンは `autocomplete="off"` にして、読み直したあとは必ず格子の並びに戻す
 * （部屋の顔ぶれが変わったあとに、ブラウザが前の選択を別のマスに当て直さないように）。
 *
 * 別れの合図は、bfcache に入らずにページが捨てられるとき、`leaveHref`（鍵と読み込みの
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
      : rooms.map((room, index) => roomCellHtml(room, index + 1)).join("\n")
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>${escapeHtml(ROOM_GRID_TITLE)}</title>
<style>
  body { margin: 0; padding: 56px 12px 12px; background: #1c1c1c; color: #eee; font-family: sans-serif; }
  .grid-controller { position: fixed; top: 8px; left: 50%; translate: -50% 0; z-index: 2; display: flex; gap: 6px; align-items: center; max-width: calc(100vw - 32px); padding: 4px 6px 4px 8px; border: 1px solid #666; border-radius: 999px; background: rgb(40 40 40 / 92%); box-shadow: 0 4px 16px rgb(0 0 0 / 45%); font-size: 12px; overflow-x: auto; }
  .grid-pad { flex: none; min-width: 24px; padding: 3px 8px; border: 1px solid #666; border-radius: 999px; text-align: center; cursor: pointer; font-variant-numeric: tabular-nums; }
  .grid-pad:hover { background: #444; }
  .grid-pad:not([for="${ROOM_FOCUS_NONE_ID}"], .is-key-ready) { border-style: dashed; }
  .grid-pad[data-mark]::after { content: attr(data-mark); margin-left: 4px; }
  .grid-pad[data-status="awaiting-answer"] { border-color: #e0a63a; }
  .grid-pad[data-status="awaiting-answer"]::after { color: #e0a63a; }
  .grid-grip { flex: none; padding: 2px 2px 2px 0; color: #999; font-size: 14px; cursor: grab; touch-action: none; user-select: none; }
  .grid-controller.is-dragging, .grid-controller.is-dragging .grid-grip { cursor: grabbing; }
  .grid-hint { flex: none; color: #aaa; white-space: nowrap; }
  .grid-hint kbd { font-family: inherit; }
  .room-grid-reload { flex: none; padding: 3px 12px; border: 1px solid #777; border-radius: 999px; color: inherit; text-decoration: none; }
  .room-grid-reload:hover { background: #444; }
  body:not(:has(#${ROOM_FOCUS_NONE_ID}:checked)) .room-grid-reload { display: none; }
${controllerHighlightCss(rooms)}
  .room-number { flex: none; min-width: 20px; padding: 0 6px; border-radius: 999px; background: #555; text-align: center; font-variant-numeric: tabular-nums; }
  .room-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(max(520px, calc((100% - var(--room-gap)) / 2)), 1fr)); gap: var(--room-gap); --room-gap: 12px; }
  .room { display: flex; flex-direction: column; border: 1px solid #555; min-width: 0; }
  .room h2 { display: flex; gap: 8px; align-items: center; margin: 0; padding: 6px 8px; font-size: 14px; background: #333; }
  .room-status { flex: none; padding: 0 8px; border: 1px solid #888; border-radius: 999px; font-size: 12px; font-weight: normal; }
  .room-status[data-status="awaiting-answer"] { border-color: #e0a63a; background: #e0a63a; color: #1c1c1c; font-weight: bold; }
  .room-focus { display: none; }
  .room-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
  .room-action { flex: none; padding: 2px 10px; border: 1px solid #777; border-radius: 999px; font-size: 12px; cursor: pointer; }
  .room-action:hover { background: #444; }
  .room-close { display: none; }
  .room-frame { container-type: inline-size; aspect-ratio: ${String(ROOM_FRAME_WIDTH_PX)} / ${String(ROOM_FRAME_HEIGHT_PX)}; overflow: hidden; }
  .room iframe { display: block; width: ${String(ROOM_FRAME_WIDTH_PX)}px; height: ${String(ROOM_FRAME_HEIGHT_PX)}px; border: 0; transform-origin: 0 0; scale: calc(100cqi / ${String(ROOM_FRAME_WIDTH_PX)}px); }
  .room:has(> .room-focus:checked) { position: fixed; inset: 0; z-index: 1; margin: 0; padding-top: 48px; background: #1c1c1c; }
  body.is-controller-moved { padding-top: 12px; }
  body.is-controller-moved .room:has(> .room-focus:checked) { padding-top: 0; }
  .room:has(> .room-focus:checked) .room-expand { display: none; }
  .room:has(> .room-focus:checked) .room-close { display: inline; }
  .room:has(> .room-focus:checked) .room-frame { flex: 1; aspect-ratio: auto; }
  .room:has(> .room-focus:checked) iframe { width: 100%; height: 100%; scale: none; }
</style>
</head>
<body>
<input class="room-focus" type="radio" name="room-focus" id="${ROOM_FOCUS_NONE_ID}" autocomplete="off" checked>
<nav class="grid-controller" aria-label="部屋の切り替え">
<span class="grid-grip" title="ドラッグで動かす" aria-hidden="true">⠿</span>
<label class="grid-pad" for="${ROOM_FOCUS_NONE_ID}" title="格子に戻る（⌥ を2度押し・⌃⌥0）">格子</label>
${rooms.map((room, index) => `<label class="grid-pad" for="${roomFocusId(room)}" title="${escapeHtml(`${roomHeading(room)}（${index < 9 ? `格子で ${String(index + 1)}・⌃⌥${String(index + 1)}` : "キーなし"}。枠が破線の部屋は中継を持たない古い tsukumo で、中で打ったキーは格子に届かない）`)}">${String(index + 1)}</label>`).join("\n")}
<span class="grid-hint">番号で拡大・<kbd>⌥⌥</kbd>で格子と往復</span>
<a class="room-grid-reload" href="${escapeHtml(page.reloadHref)}">再読み込み</a>
</nav>
<div class="room-grid">
${cells}
</div>
<script>
  const gridKeyMessageKind = ${JSON.stringify(GRID_KEY_MESSAGE_KIND)};
  const toggleMessageKind = ${JSON.stringify(GRID_TOGGLE_MESSAGE_KIND)};
  const roomReadyMessageKind = ${JSON.stringify(GRID_ROOM_READY_MESSAGE_KIND)};
  const roomStatusMessageKind = ${JSON.stringify(GRID_ROOM_STATUS_MESSAGE_KIND)};
  const roomStatusMarks = ${JSON.stringify(ROOM_STATUS_MARKS)};
  const openRoomStatuses = new Set(${JSON.stringify(OPEN_ROOM_STATUSES)});
  const endedRoomStatuses = new Set(${JSON.stringify(ENDED_ROOM_STATUSES)});
  const optionDoubleTapMs = ${String(OPTION_DOUBLE_TAP_MS)};
  const noneFocus = document.getElementById(${JSON.stringify(ROOM_FOCUS_NONE_ID)});
  const roomFocuses = [...document.querySelectorAll(".room > .room-focus")];
  const frames = roomFocuses.map((focus) => focus.closest(".room").querySelector("iframe"));
  const readyFrames = new Set();
  const roomStatuses = frames.map(() => ({ status: "none", endedWhileCollapsed: false }));
  let lastDigit = 1;
  function drawRoomStatus(index) {
    const { status, endedWhileCollapsed } = roomStatuses[index];
    const shown = status !== "none" && (!endedRoomStatuses.has(status) || endedWhileCollapsed);
    const label = roomFocuses[index].closest(".room").querySelector(".room-status");
    const pad = document.querySelector(\`.grid-pad[for="\${roomFocuses[index].id}"]\`);
    if (shown) {
      label.textContent = roomStatusMarks[status].label;
      label.dataset.status = status;
      pad.dataset.mark = roomStatusMarks[status].mark;
      pad.dataset.status = status;
    } else {
      label.textContent = "";
      delete label.dataset.status;
      delete pad.dataset.mark;
      delete pad.dataset.status;
    }
    label.hidden = !shown;
  }
  function receiveRoomStatus(index, status) {
    if (status !== "none" && !Object.hasOwn(roomStatusMarks, status)) return;
    const previous = roomStatuses[index];
    if (previous.status === status) return;
    roomStatuses[index] = {
      status,
      endedWhileCollapsed: !roomFocuses[index].checked && openRoomStatuses.has(previous.status) && endedRoomStatuses.has(status),
    };
    drawRoomStatus(index);
  }
  function acknowledgeRoom(index) {
    if (!roomStatuses[index].endedWhileCollapsed) return;
    roomStatuses[index] = { ...roomStatuses[index], endedWhileCollapsed: false };
    drawRoomStatus(index);
  }
  function keepFocusOnGrid() {
    if (document.activeElement instanceof HTMLIFrameElement) document.activeElement.blur();
    window.focus();
  }
  function showGrid() {
    noneFocus.checked = true;
    keepFocusOnGrid();
  }
  function showRoom(digit) {
    if (digit === 0) {
      showGrid();
      return;
    }
    const focus = roomFocuses[digit - 1];
    if (focus === undefined) return;
    if (focus.checked) {
      showGrid();
      return;
    }
    focus.checked = true;
    lastDigit = digit;
    acknowledgeRoom(digit - 1);
    const frame = frames[digit - 1];
    if (readyFrames.has(frame)) {
      frame.focus();
    } else {
      keepFocusOnGrid();
    }
  }
  function toggleGrid() {
    if (noneFocus.checked) {
      showRoom(lastDigit);
    } else {
      showGrid();
    }
  }
  roomFocuses.forEach((focus, index) => {
    focus.addEventListener("change", () => {
      lastDigit = index + 1;
      acknowledgeRoom(index);
    });
  });
  let lastOptionTapAt;
  addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    const isLoneOption = (event.code === "AltLeft" || event.code === "AltRight") && !event.repeat && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    if (isLoneOption) {
      if (lastOptionTapAt !== undefined && event.timeStamp - lastOptionTapAt <= optionDoubleTapMs) {
        lastOptionTapAt = undefined;
        toggleGrid();
      } else {
        lastOptionTapAt = event.timeStamp;
      }
      return;
    }
    lastOptionTapAt = undefined;
    const match = /^(?:Digit|Numpad)(\\d)$/.exec(event.code);
    if (match === null || event.metaKey || event.shiftKey) return;
    const digit = Number(match[1]);
    const isGridKey = event.ctrlKey && event.altKey;
    const isPlainOnGrid = !event.ctrlKey && !event.altKey && noneFocus.checked && digit !== 0;
    if (!isGridKey && !isPlainOnGrid) return;
    event.preventDefault();
    showRoom(digit);
  });
  addEventListener("message", (event) => {
    const index = frames.findIndex((frame) => frame.contentWindow === event.source);
    if (index === -1) return;
    if (event.data?.kind === roomReadyMessageKind) {
      readyFrames.add(frames[index]);
      document.querySelector(\`.grid-pad[for="\${roomFocuses[index].id}"]\`)?.classList.add("is-key-ready");
      return;
    }
    if (event.data?.kind === toggleMessageKind) {
      toggleGrid();
      return;
    }
    if (event.data?.kind === roomStatusMessageKind) {
      receiveRoomStatus(index, event.data.status);
      return;
    }
    const digit = event.data?.digit;
    if (event.data?.kind !== gridKeyMessageKind || !Number.isInteger(digit) || digit < 0 || digit > 9) return;
    showRoom(digit);
  });
  const controller = document.querySelector(".grid-controller");
  const grip = controller.querySelector(".grid-grip");
  const controllerPlaceKey = "tsukumo-grid-controller-place";
  function placeController(left, top) {
    const box = controller.getBoundingClientRect();
    const x = Math.min(Math.max(0, left), Math.max(0, innerWidth - box.width));
    const y = Math.min(Math.max(0, top), Math.max(0, innerHeight - box.height));
    controller.style.left = x + "px";
    controller.style.top = y + "px";
    controller.style.translate = "none";
    document.body.classList.add("is-controller-moved");
    return { x, y };
  }
  try {
    const saved = JSON.parse(localStorage.getItem(controllerPlaceKey) ?? "null");
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) placeController(saved.x, saved.y);
  } catch {}
  let dragFrom;
  grip.addEventListener("pointerdown", (event) => {
    const box = controller.getBoundingClientRect();
    dragFrom = { dx: event.clientX - box.left, dy: event.clientY - box.top };
    grip.setPointerCapture(event.pointerId);
    controller.classList.add("is-dragging");
    event.preventDefault();
  });
  grip.addEventListener("pointermove", (event) => {
    if (dragFrom === undefined) return;
    placeController(event.clientX - dragFrom.dx, event.clientY - dragFrom.dy);
  });
  function endDrag() {
    if (dragFrom === undefined) return;
    dragFrom = undefined;
    controller.classList.remove("is-dragging");
    const box = controller.getBoundingClientRect();
    try {
      localStorage.setItem(controllerPlaceKey, JSON.stringify({ x: box.left, y: box.top }));
    } catch {}
  }
  grip.addEventListener("pointerup", endDrag);
  grip.addEventListener("pointercancel", endDrag);
  addEventListener("resize", () => {
    if (controller.style.translate !== "none") return;
    const box = controller.getBoundingClientRect();
    placeController(box.left, box.top);
  });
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

/** 部屋1つぶんの `<section>`。見出しに番号・状態の語（届くまで隠す）と、部屋の名前・作業ツリー名・ブランチ・ポートを出す。 */
function roomCellHtml(room: Room, number: number): string {
  const focusId = roomFocusId(room)
  return `<section class="room">
<input class="room-focus" type="radio" name="room-focus" id="${focusId}" autocomplete="off">
<h2><span class="room-number">${String(number)}</span><span class="room-status" hidden></span><label class="room-title" for="${focusId}">${escapeHtml(roomHeading(room))}</label><label class="room-action room-expand" for="${focusId}">拡大</label><label class="room-action room-close" for="${ROOM_FOCUS_NONE_ID}">格子に戻る</label></h2>
<div class="room-frame"><iframe src="${escapeHtml(room.url)}"></iframe></div>
</section>`
}

function roomFocusId(room: Room): string {
  return `room-focus-${String(room.port)}`
}

function roomHeading(room: Room): string {
  return [room.name, room.worktree, room.branch, String(room.port)]
    .filter((part): part is string => part !== undefined)
    .join(" ・ ")
}

/** いま選ばれている側（格子か、広げた部屋）のコントローラーの札を塗る CSS。 */
function controllerHighlightCss(rooms: readonly Room[]): string {
  return [ROOM_FOCUS_NONE_ID, ...rooms.map((room) => roomFocusId(room))]
    .map(
      (id) =>
        `  body:has(#${id}:checked) .grid-pad[for="${id}"] { background: #e8e8e8; border-color: #e8e8e8; color: #1c1c1c; }`,
    )
    .join("\n")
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
