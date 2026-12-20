// 格子のページの `<script>` の中身を組む。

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
import { listResizerScript, listWidthScript } from "./list-width-script.ts"
import { roomDigestScript } from "./room-digest-script.ts"
import { HIDDEN_QUERY_NAME, PORT_QUERY_NAME, type Room } from "./room-grid.ts"
import { roomViewScript } from "./room-view-script.ts"

/** その部屋を開いていないあいだにこの語から `ENDED_ROOM_STATUSES` の語へ替わった部屋だけ、終わった語を出す。 */
const OPEN_ROOM_STATUSES = ["awaiting-answer", "working"] as const satisfies readonly RoomStatus[]

/** その部屋を開いていないあいだに替わったときだけ出し、開いたら外す語。 */
const ENDED_ROOM_STATUSES = ["done", "stopped"] as const satisfies readonly RoomStatus[]

/**
 * `<script>` の中身。
 *
 * 表示は `state`（`{ view, room }`）の1つで持つ。入力（番号の札・キー・マスと行とボタンのクリック・部屋から届くキー）は
 * すべて `nextView`（`roomViewScript`）に通し、変わったら描画の関数 `paint` が `body` の `data-view`・選んだ部屋の
 * `data-selected`・札と切り替えと行の `aria-pressed`・フォーカス・sessionStorage をまとめて塗る。
 * ⌥ の2度押し（`readOptionDoubleTap`）は、格子のページで打てば格子と選んでいる部屋の一覧を、
 * 部屋の中で打てばその部屋を開く入力にする。格子を出しているあいだは修飾キーなしの 1〜9 でも開く。
 * 部屋の中で打ったキーは部屋の側が `GRID_KEY_MESSAGE_KIND`・`GRID_TOGGLE_MESSAGE_KIND` のメッセージで渡してくるので、
 * 送り主が自分の iframe のものだけを受ける。
 * 開いた部屋へは、`GRID_ROOM_READY_MESSAGE_KIND` を送ってきた部屋にだけフォーカスを移して `GRID_ROOM_EXPANDED_MESSAGE_KIND` を送る。
 * 送ってこない部屋（中継を持たない古い tsukumo）へは移さず、格子のページに残す。その札は枠を破線にする。
 * 部屋が `GRID_ROOM_STATUS_MESSAGE_KIND` で渡す状態の語は、マスの頭と一覧の行に語、番号の札に記号（`ROOM_STATUS_MARKS`）で出す。
 * 完了・止めたは、その部屋を開いていないあいだに作業中か答え待ちから替わったときだけ出し、開いたら外す。
 * 同じ語が届き直しても何も変えない（部屋の読み直しで印を消さない）。
 * 語と未読の印は部屋の port ごとにタブの sessionStorage に写し、格子を読み直したあとに戻す。
 * 一覧の行の様子は `roomDigestScript` が部屋に求めて受け、メモリにだけ持って `drawRoomDigest` が `textContent` と `src` に入れる。
 * コントローラーは左端のつまみでドラッグして動かせ、置いた位置は localStorage に覚える。
 * 一覧の幅は `listResizerScript` が一覧の右のつまみで変え、localStorage に覚える。
 *
 * 別れの合図は、bfcache に入らずにページが捨てられるとき、`leaveHref`（鍵と読み込みの
 * 番号入り）に隠れていたミリ秒（見えていれば 0）を付けて `sendBeacon` で送る。読み込んだ時点で隠れて
 * いれば、その時刻から数える（裏で開かれて止められたページが 0 を送らないように）。
 *
 * `bringToFrontHref`（鍵入り）があるときだけ、各マスの頭に出る「元のタブへ」を押すとその部屋の port を足して POST し、
 * 前に出せなかったときは応答の本文（タブが見つからない・失敗の理由）をそのマスの頭に出す。開いているあいだも押せる。
 */
export function roomGridScript(
  rooms: readonly Room[],
  page: {
    readonly leaveHref: string
    readonly bringToFrontHref?: string
  },
): string {
  return `  const gridKeyMessageKind = ${JSON.stringify(GRID_KEY_MESSAGE_KIND)};
  const toggleMessageKind = ${JSON.stringify(GRID_TOGGLE_MESSAGE_KIND)};
  const roomReadyMessageKind = ${JSON.stringify(GRID_ROOM_READY_MESSAGE_KIND)};
  const roomStatusMessageKind = ${JSON.stringify(GRID_ROOM_STATUS_MESSAGE_KIND)};
  const roomExpandedMessageKind = ${JSON.stringify(GRID_ROOM_EXPANDED_MESSAGE_KIND)};
  const roomStatusMarks = ${JSON.stringify(ROOM_STATUS_MARKS)};
  const openRoomStatuses = new Set(${JSON.stringify(OPEN_ROOM_STATUSES)});
  const endedRoomStatuses = new Set(${JSON.stringify(ENDED_ROOM_STATUSES)});
  const optionDoubleTapMs = ${String(OPTION_DOUBLE_TAP_MS)};
  const ports = ${JSON.stringify(rooms.map((room) => room.port))};
${roomViewScript()}
  const cells = [...document.querySelectorAll(".room")];
  const pads = [...document.querySelectorAll(".grid-pad")];
  const rows = [...document.querySelectorAll(".room-row")];
  const switchButtons = [...document.querySelectorAll(".grid-switch button")];
  const frames = cells.map((cell) => cell.querySelector("iframe"));
  const readyFrames = new Set();
  const roomStatusesKey = "tsukumo-grid-room-statuses";
  const roomStatuses = readSavedRoomStatuses();
  roomStatuses.forEach((_, index) => drawRoomStatus(index));
  let state = readSavedView(ports);
  function isRoomStatus(status) {
    return status === "none" || Object.hasOwn(roomStatusMarks, status);
  }
  function readSavedRoomStatuses() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(roomStatusesKey) ?? "{}");
      return ports.map((port) => {
        const entry = Object.hasOwn(saved, String(port)) ? saved[String(port)] : undefined;
        return isRoomStatus(entry?.status) && typeof entry.endedWhileCollapsed === "boolean"
          ? { status: entry.status, endedWhileCollapsed: entry.endedWhileCollapsed }
          : { status: "none", endedWhileCollapsed: false };
      });
    } catch {
      return ports.map(() => ({ status: "none", endedWhileCollapsed: false }));
    }
  }
  function setRoomStatus(index, next) {
    roomStatuses[index] = next;
    drawRoomStatus(index);
    try {
      sessionStorage.setItem(roomStatusesKey, JSON.stringify(Object.fromEntries(ports.map((port, i) => [String(port), roomStatuses[i]]))));
    } catch {}
  }
  function drawRoomStatus(index) {
    const { status, endedWhileCollapsed } = roomStatuses[index];
    const shown = status !== "none" && (!endedRoomStatuses.has(status) || endedWhileCollapsed);
    const pad = pads[index];
    [cells[index].querySelector(".room-status"), rows[index].querySelector(".row-status")].forEach((label) => {
      if (shown) {
        label.textContent = roomStatusMarks[status].label;
        label.dataset.status = status;
      } else {
        label.textContent = "";
        delete label.dataset.status;
      }
      label.hidden = !shown;
    });
    if (shown) {
      pad.dataset.mark = roomStatusMarks[status].mark;
      pad.dataset.status = status;
    } else {
      delete pad.dataset.mark;
      delete pad.dataset.status;
    }
  }
  function isOpenRoom(index) {
    return state.view !== "grid" && state.room === ports[index];
  }
  function receiveRoomStatus(index, status) {
    if (!isRoomStatus(status)) return;
    const previous = roomStatuses[index];
    if (previous.status === status) return;
    setRoomStatus(index, {
      status,
      endedWhileCollapsed: !isOpenRoom(index) && openRoomStatuses.has(previous.status) && endedRoomStatuses.has(status),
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
  function enterRoom(index) {
    acknowledgeRoom(index);
    const frame = frames[index];
    if (readyFrames.has(frame)) {
      frame.focus();
      frame.contentWindow.postMessage({ kind: roomExpandedMessageKind }, new URL(frame.src).origin);
    } else {
      keepFocusOnGrid();
    }
  }
  function paint() {
    const selected = ports.indexOf(state.room);
    const open = state.view !== "grid";
    document.body.dataset.view = state.view;
    cells.forEach((cell, index) => cell.toggleAttribute("data-selected", open && index === selected));
    [...pads, ...rows].forEach((button) => button.setAttribute("aria-pressed", String(open && ports.indexOf(Number(button.dataset.port)) === selected)));
    switchButtons.forEach((button) => button.setAttribute("aria-pressed", String((button.dataset.view === "grid") === !open)));
    saveView(state);
    if (open) {
      enterRoom(selected);
    } else {
      keepFocusOnGrid();
    }
  }
  function input(kind, port) {
    if (ports.length === 0) return;
    const previous = state;
    state = nextView(previous, { kind, port }, ports);
    if (state !== previous) paint();
  }
  function digitInput(digit) {
    if (digit === 0) {
      input("close");
    } else {
      input("open", ports[digit - 1]);
    }
  }
  if (state.view !== "grid") paint();
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : undefined;
    const button = target?.closest("button");
    if (button === null || button === undefined) return;
    const port = Number(button.dataset.port ?? button.closest(".room")?.dataset.port);
    if (button.classList.contains("grid-pad")) input("pad", port);
    else if (button.classList.contains("room-row")) input("row", port);
    else if (button.classList.contains("room-title") || button.classList.contains("room-open")) input("cell-open", port);
    else if (button.classList.contains("room-expand")) input("expand");
    else if (button.classList.contains("room-collapse")) input("collapse");
    else if (button.dataset.view === "grid") input("switch-grid");
    else if (button.dataset.view === "list") input("switch-list");
  });
  let lastOptionTapAt;
  addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    const isLoneOption = (event.code === "AltLeft" || event.code === "AltRight") && !event.repeat && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    if (isLoneOption) {
      if (lastOptionTapAt !== undefined && event.timeStamp - lastOptionTapAt <= optionDoubleTapMs) {
        lastOptionTapAt = undefined;
        input("page-toggle");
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
    const isPlainOnGrid = !event.ctrlKey && !event.altKey && state.view === "grid" && digit !== 0;
    if (!isGridKey && !isPlainOnGrid) return;
    event.preventDefault();
    digitInput(digit);
  });
  addEventListener("message", (event) => {
    const index = frames.findIndex((frame) => frame.contentWindow === event.source);
    if (index === -1) return;
    if (event.data?.kind === roomReadyMessageKind) {
      readyFrames.add(frames[index]);
      pads[index].classList.add("is-key-ready");
      return;
    }
    if (event.data?.kind === toggleMessageKind) {
      input("open", ports[index]);
      return;
    }
    if (event.data?.kind === roomStatusMessageKind) {
      receiveRoomStatus(index, event.data.status);
      return;
    }
    const digit = event.data?.digit;
    if (event.data?.kind !== gridKeyMessageKind || !Number.isInteger(digit) || digit < 0 || digit > 9) return;
    digitInput(digit);
  });
  function drawRoomDigest(index) {
    const digest = roomDigests.get(index);
    const row = rows[index];
    const face = row.querySelector(".row-face");
    if (digest.faceUrl === undefined) {
      face.hidden = true;
    } else {
      face.src = digest.faceUrl;
      face.hidden = false;
    }
    row.querySelector(".row-speaker").textContent = digest.speaker;
    row.querySelector(".row-speech-text").textContent = digest.latestSpeech ?? "";
    row.querySelector(".row-speech").hidden = digest.latestSpeech === undefined;
    const progress = digest.progress;
    row.querySelector(".row-progress").hidden = progress.kind === "none";
    row.querySelector(".row-track").replaceChildren(...(progress.segments ?? []).map((segment) => {
      const part = document.createElement("i");
      part.dataset.segment = segment;
      return part;
    }));
    row.querySelector(".row-position").textContent = progress.position ?? "";
    row.querySelector(".row-phase").textContent = progress.headLabel ?? "";
    row.querySelector(".row-time").textContent = [progress.elapsed, progress.estimate].filter((part) => part !== undefined).join("・");
  }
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
${roomDigestScript()}
${listWidthScript()}
${listResizerScript()}
  const leaveHref =${JSON.stringify(page.leaveHref).replaceAll("<", "\\u003c")};
  let hiddenSince = document.visibilityState === "hidden" ? performance.now() : undefined;
  function markPageHidden() {
    document.body.classList.toggle("is-page-hidden", document.visibilityState === "hidden");
  }
  markPageHidden();
  document.addEventListener("visibilitychange", () => {
    hiddenSince = document.visibilityState === "hidden" ? performance.now() : undefined;
    markPageHidden();
  });
  addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    const leave = new URL(leaveHref, location.href);
    leave.searchParams.set("${HIDDEN_QUERY_NAME}", String(hiddenSince === undefined ? 0 : Math.round(performance.now() - hiddenSince)));
    navigator.sendBeacon(leave);
  });`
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
