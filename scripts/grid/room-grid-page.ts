// 格子1枚ぶんの HTML を組む。

import { ROOM_STATUS_MARKS } from "../../src/browser/components/page/conversation/domain/room-status.ts"
import {
  GRID_KEY_MESSAGE_KIND,
  GRID_ROOM_EXPANDED_MESSAGE_KIND,
  GRID_ROOM_READY_MESSAGE_KIND,
  GRID_ROOM_STATUS_MESSAGE_KIND,
  GRID_TOGGLE_MESSAGE_KIND,
  OPTION_DOUBLE_TAP_MS,
  type RoomStatus,
} from "../../src/browser/lib/grid-key.ts"
import { escapeHtml } from "../../src/shared/utils/escape-html.ts"
import { HIDDEN_QUERY_NAME, PORT_QUERY_NAME, type Room } from "./room-grid.ts"

const ROOM_GRID_TITLE = "tsukumoの格子"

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
 * ⌥ の2度押し（`readOptionDoubleTap`）は、格子のページで打てば格子と直前に広げた部屋（無ければ 1 番）を、
 * 部屋の中で打てば格子とその部屋を行き来する。
 * 格子を出しているあいだは修飾キーなしの 1〜9 でも広げる。そのため格子に戻すときはフォーカスを格子のページへ移す。
 * 部屋の中で打ったキーは部屋の側が `GRID_KEY_MESSAGE_KIND`・`GRID_TOGGLE_MESSAGE_KIND` のメッセージで渡してくるので、
 * 送り主が自分の iframe のものだけを受ける。
 * 広げた部屋へは、キーでもラベルでもフォーカスを移して `GRID_ROOM_EXPANDED_MESSAGE_KIND` を送り、入力欄でそのまま打てるようにする。
 * ただし `GRID_ROOM_READY_MESSAGE_KIND` を送ってこない部屋（中継を持たない古い tsukumo）へは移さず、
 * 格子のページに残す。その札は枠を破線にする。
 * 部屋が `GRID_ROOM_STATUS_MESSAGE_KIND` で渡す状態の語は、マスの頭の番号の後ろに語、番号の札に記号（`ROOM_STATUS_MARKS`）で出す。
 * 完了・止めたは、その部屋を広げていないあいだに作業中か答え待ちから替わったときだけ出し、広げたら外す。
 * 同じ語が届き直しても何も変えない（部屋の読み直しで印を消さない）。
 * 語と未読の印はタブの sessionStorage に部屋ごとに写し、格子を読み直したあとに戻す。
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
 *
 * `bringToFrontHref`（鍵入り）があるときだけ、各マスの頭に「元のタブへ」を出す。押すとその部屋の port を足して POST し、
 * 前に出せなかったときは応答の本文（タブが見つからない・失敗の理由）をそのマスの頭に出す。広げているあいだも押せる。
 */
export function buildRoomGridHtml(
  rooms: readonly Room[],
  page: {
    readonly reloadHref: string
    readonly leaveHref: string
    readonly bringToFrontHref?: string
  },
): string {
  const canBringToFront = page.bringToFrontHref !== undefined
  const cells =
    rooms.length === 0
      ? `<p class="room-grid-empty">並べる部屋が無い（所在を書いた動いている tsukumo が見つからなかった）</p>`
      : rooms.map((room, index) => roomCellHtml(room, index + 1, canBringToFront)).join("\n")
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>${escapeHtml(ROOM_GRID_TITLE)}</title>
<style>
  body { margin: 0; padding: 56px 12px 12px; background: #1c1c1c; color: #eee; font-family: sans-serif; }
  .grid-controller { position: fixed; top: 8px; left: 50%; translate: -50% 0; z-index: 2; display: flex; gap: 6px; align-items: center; width: max-content; max-width: calc(100vw - 32px); padding: 4px 6px 4px 8px; border: 1px solid #666; border-radius: 999px; background: rgb(40 40 40 / 92%); box-shadow: 0 4px 16px rgb(0 0 0 / 45%); font-size: 12px; overflow-x: auto; }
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
  .room-grid-reload { position: sticky; right: 0; flex: none; padding: 3px 12px; border: 1px solid #777; border-radius: 999px; background: rgb(40 40 40); color: inherit; text-decoration: none; }
  .room-grid-reload:hover { background: #444; }
  body:not(:has(#${ROOM_FOCUS_NONE_ID}:checked)) .room-grid-reload { display: none; }
${controllerHighlightCss(rooms)}
  .room-number { flex: none; min-width: 20px; padding: 0 6px; border-radius: 999px; background: #555; text-align: center; font-variant-numeric: tabular-nums; }
  .room-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, max(520px, calc((100% - var(--room-gap)) / 2))), 1fr)); gap: var(--room-gap); --room-gap: 12px; }
  .room { display: flex; flex-direction: column; border: 1px solid #555; min-width: 0; }
  .room h2 { display: flex; gap: 8px; align-items: center; margin: 0; padding: 6px 8px; font-size: 14px; background: #333; }
  .room-status { flex: none; padding: 0 8px; border: 1px solid #888; border-radius: 999px; font-size: 12px; font-weight: normal; }
  .room-status[data-status="awaiting-answer"] { border-color: #e0a63a; background: #e0a63a; color: #1c1c1c; font-weight: bold; }
  .room-focus { display: none; }
  .room-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
  .room-place { margin-left: 10px; color: #aaa; font-weight: normal; }
  .room-action { flex: none; padding: 2px 10px; border: 1px solid #777; border-radius: 999px; font-size: 12px; cursor: pointer; }
  .room-action:hover { background: #444; }
  .room-bring-to-front { background: none; color: inherit; font-family: inherit; font-weight: inherit; }
  .room-bring-to-front:disabled { cursor: progress; opacity: 0.6; }
  .room-bring-to-front-result { flex: none; color: #e0a63a; font-size: 12px; font-weight: normal; }
  .room-close { display: none; }
  .room-frame { container-type: inline-size; aspect-ratio: ${String(ROOM_FRAME_WIDTH_PX)} / ${String(ROOM_FRAME_HEIGHT_PX)}; overflow: hidden; }
  .room iframe { display: block; width: ${String(ROOM_FRAME_WIDTH_PX)}px; height: ${String(ROOM_FRAME_HEIGHT_PX)}px; border: 0; transform-origin: 0 0; scale: calc(100cqi / ${String(ROOM_FRAME_WIDTH_PX)}px); }
  .room:has(> .room-focus:checked) { position: fixed; inset: 0; z-index: 1; margin: 0; padding-top: 48px; background: #1c1c1c; }
  body.is-controller-moved { padding-top: 12px; }
  body.is-controller-moved .room:has(> .room-focus:checked) { padding-top: 0; }
  .room:has(> .room-focus:checked) .room-expand { display: none; }
  .room:has(> .room-focus:checked) .room-title { visibility: hidden; }
  .room:has(> .room-focus:checked) .room-close { display: inline; }
  .room:has(> .room-focus:checked) .room-frame { flex: 1; aspect-ratio: auto; }
  .room:has(> .room-focus:checked) iframe { width: 100%; height: 100%; scale: none; }
  @media (max-width: 600px) {
    .grid-hint { display: none; }
  }
</style>
</head>
<body>
<input class="room-focus" type="radio" name="room-focus" id="${ROOM_FOCUS_NONE_ID}" autocomplete="off" checked>
<nav class="grid-controller" aria-label="部屋の切り替え">
<span class="grid-grip" title="ドラッグで動かす" aria-hidden="true">⠿</span>
<label class="grid-pad" for="${ROOM_FOCUS_NONE_ID}" title="格子に戻る（⌥ を2度押し・⌃⌥0）">格子</label>
${rooms.map((room, index) => `<label class="grid-pad" for="${roomFocusId(room)}" title="${escapeHtml(`${roomDetail(room)}（${index < 9 ? `格子で ${String(index + 1)}・⌃⌥${String(index + 1)}` : "キーなし"}。枠が破線の部屋は中継を持たない古い tsukumo で、中で打ったキーは格子に届かない）`)}">${String(index + 1)}</label>`).join("\n")}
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
  const roomExpandedMessageKind = ${JSON.stringify(GRID_ROOM_EXPANDED_MESSAGE_KIND)};
  const roomStatusMarks = ${JSON.stringify(ROOM_STATUS_MARKS)};
  const openRoomStatuses = new Set(${JSON.stringify(OPEN_ROOM_STATUSES)});
  const endedRoomStatuses = new Set(${JSON.stringify(ENDED_ROOM_STATUSES)});
  const optionDoubleTapMs = ${String(OPTION_DOUBLE_TAP_MS)};
  const noneFocus = document.getElementById(${JSON.stringify(ROOM_FOCUS_NONE_ID)});
  const roomFocuses = [...document.querySelectorAll(".room > .room-focus")];
  const frames = roomFocuses.map((focus) => focus.closest(".room").querySelector("iframe"));
  const readyFrames = new Set();
  const roomStatusesKey = "tsukumo-grid-room-statuses";
  const roomStatuses = readSavedRoomStatuses();
  roomStatuses.forEach((_, index) => drawRoomStatus(index));
  let lastDigit = 1;
  function isRoomStatus(status) {
    return status === "none" || Object.hasOwn(roomStatusMarks, status);
  }
  function readSavedRoomStatuses() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(roomStatusesKey) ?? "{}");
      return roomFocuses.map((focus) => {
        const entry = Object.hasOwn(saved, focus.id) ? saved[focus.id] : undefined;
        return isRoomStatus(entry?.status) && typeof entry.endedWhileCollapsed === "boolean"
          ? { status: entry.status, endedWhileCollapsed: entry.endedWhileCollapsed }
          : { status: "none", endedWhileCollapsed: false };
      });
    } catch {
      return roomFocuses.map(() => ({ status: "none", endedWhileCollapsed: false }));
    }
  }
  function setRoomStatus(index, next) {
    roomStatuses[index] = next;
    drawRoomStatus(index);
    try {
      sessionStorage.setItem(roomStatusesKey, JSON.stringify(Object.fromEntries(roomFocuses.map((focus, i) => [focus.id, roomStatuses[i]]))));
    } catch {}
  }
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
    if (!isRoomStatus(status)) return;
    const previous = roomStatuses[index];
    if (previous.status === status) return;
    setRoomStatus(index, {
      status,
      endedWhileCollapsed: !roomFocuses[index].checked && openRoomStatuses.has(previous.status) && endedRoomStatuses.has(status),
    });
  }
  function acknowledgeRoom(index) {
    if (!roomStatuses[index].endedWhileCollapsed) return;
    setRoomStatus(index, { ...roomStatuses[index], endedWhileCollapsed: false });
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
    enterRoom(digit - 1);
  }
  function enterRoom(index) {
    lastDigit = index + 1;
    acknowledgeRoom(index);
    const frame = frames[index];
    if (readyFrames.has(frame)) {
      frame.focus();
      frame.contentWindow.postMessage({ kind: roomExpandedMessageKind }, new URL(frame.src).origin);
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
    focus.addEventListener("change", () => enterRoom(index));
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
      showRoom(index + 1);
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
${bringToFrontScript(page.bringToFrontHref)}
  const leaveHref =${JSON.stringify(page.leaveHref).replaceAll("<", "\\u003c")};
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

/**
 * 部屋1つぶんの `<section>`。見出しに番号・状態の語（届くまで隠す）と、部屋の名前・作業ツリー名を出す。
 * ブランチは作業ツリー名と違うときだけ出し、ポートは title にだけ載せる。
 */
function roomCellHtml(room: Room, number: number, canBringToFront: boolean): string {
  const focusId = roomFocusId(room)
  const place = roomPlace(room)
  const placeHtml = place === "" ? "" : `<span class="room-place">${escapeHtml(place)}</span>`
  const bringToFrontHtml = canBringToFront
    ? `<span class="room-bring-to-front-result" role="status" hidden></span><button type="button" class="room-action room-bring-to-front" data-port="${String(room.port)}">元のタブへ</button>`
    : ""
  return `<section class="room">
<input class="room-focus" type="radio" name="room-focus" id="${focusId}" autocomplete="off">
<h2><span class="room-number">${String(number)}</span><span class="room-status" hidden></span><label class="room-title" for="${focusId}" title="${escapeHtml(roomDetail(room))}"><span class="room-name">${escapeHtml(room.name)}</span>${placeHtml}</label>${bringToFrontHtml}<label class="room-action room-expand" for="${focusId}">拡大</label><label class="room-action room-close" for="${ROOM_FOCUS_NONE_ID}">格子に戻る</label></h2>
<div class="room-frame"><iframe src="${escapeHtml(room.url)}"></iframe></div>
</section>`
}

function bringToFrontScript(href?: string): string {
  if (href === undefined) {
    return ""
  }
  return `  const bringToFrontHref = ${JSON.stringify(href).replaceAll("<", "\\u003c")};
  document.querySelectorAll(".room-bring-to-front").forEach((button) => {
    const result = button.closest(".room").querySelector(".room-bring-to-front-result");
    button.addEventListener("click", async () => {
      button.disabled = true;
      const target = new URL(bringToFrontHref, location.href);
      target.searchParams.set(${JSON.stringify(PORT_QUERY_NAME)}, button.dataset.port);
      let message;
      try {
        const response = await fetch(target, { method: "POST" });
        message = response.ok ? "" : await response.text();
      } catch {
        message = "格子のサーバに届かなかった";
      }
      result.textContent = message;
      result.hidden = message === "";
      button.disabled = false;
    });
  });`
}

function roomFocusId(room: Room): string {
  return `room-focus-${String(room.port)}`
}

/** 部屋の名前・作業ツリー名・ブランチ・ポートを全部並べた語。title に載せる。 */
function roomDetail(room: Room): string {
  return [room.name, room.worktree, room.branch, String(room.port)]
    .filter((part): part is string => part !== undefined)
    .join(" ・ ")
}

/** 見出しで部屋の名前に添える作業ツリー名。ブランチは作業ツリー名と違うときだけ続ける。 */
function roomPlace(room: Room): string {
  const branch = room.branch === room.worktree ? undefined : room.branch
  return [room.worktree, branch].filter((part): part is string => part !== undefined).join(" ・ ")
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
