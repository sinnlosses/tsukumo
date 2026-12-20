// 格子のページの `<script>` の中身を組む。

import {
  GRID_JUMP_AWAITING_COMMAND,
  GRID_KEY_MESSAGE_KIND,
  GRID_ROOM_EXPANDED_MESSAGE_KIND,
  GRID_ROOM_READY_MESSAGE_KIND,
  GRID_ROOM_STATUS_MESSAGE_KIND,
  GRID_TOGGLE_MESSAGE_KIND,
  OPTION_DOUBLE_TAP_MS,
} from "../../src/browser/lib/grid-key.ts"
import { awaitingJumpScript } from "./awaiting-jump-script.ts"
import { bringToFrontScript } from "./bring-to-front-script.ts"
import { listResizerScript, listWidthScript } from "./list-width-script.ts"
import { type HubRoomActions, roomActionScript } from "./room-action-script.ts"
import { roomDigestScript } from "./room-digest-script.ts"
import type { Room } from "./room-grid.ts"
import { roomMenuScript } from "./room-menu-script.ts"
import { roomStatusScript } from "./room-status-script.ts"
import { roomViewScript } from "./room-view-script.ts"
import { type HubStopAll, stopHubScript } from "./stop-hub-script.ts"
import { worktreeRemoveScript } from "./worktree-remove-script.ts"
import { worktreeStateScript } from "./worktree-state-script.ts"

/**
 * `<script>` の中身。
 *
 * 表示は `state`（`{ view, room }`）の1つで持つ。入力（キー・マスと行とボタンのクリック・部屋から届くキー）は
 * すべて `nextView`（`roomViewScript`）に通し、変わったら描画の関数 `paint` が `body` の `data-view`・選んだ部屋の
 * `data-selected`・切り替えと行の `aria-pressed`・フォーカス・sessionStorage をまとめて塗り、開いている行のメニューを閉じる。
 * 行のメニューの「開く」は行と同じ入力にする。メニューのキーとフォーカスは `roomMenuScript`。
 * ⌥ の2度押し（`readOptionDoubleTap`）は、格子のページで打てば格子と選んでいる部屋の一覧を、
 * 部屋の中で打てばその部屋を開く入力にする。格子を出しているあいだは修飾キーなしの 1〜9 でも開く。
 * 部屋の中で打ったキーは部屋の側が `GRID_KEY_MESSAGE_KIND`・`GRID_TOGGLE_MESSAGE_KIND` のメッセージで渡してくるので、
 * 送り主が自分の iframe のものだけを受ける。
 * 開いた部屋へは、`GRID_ROOM_READY_MESSAGE_KIND` を送ってきた部屋にだけフォーカスを移して `GRID_ROOM_EXPANDED_MESSAGE_KIND` を送る。
 * 送ってこない部屋（中継を持たない古い tsukumo）へは移さず、格子のページに残す。その行は番号の枠を破線にする。
 * マス（`cells`）とサイドバーの行（`rows`）は `ports` の順に `data-port` で引き、ボタンの port は `[data-port]` の器から読む。
 * 部屋が `GRID_ROOM_STATUS_MESSAGE_KIND` で渡す状態の語は `roomStatusScript` が受ける。
 * 行の様子は `roomDigestScript` が部屋に求めて受け、メモリにだけ持って `drawRoomDigest` が `textContent` と `src` に入れる。
 * サイドバーの幅は `listResizerScript` がサイドバーの右の縁のつまみで変え、localStorage に覚える。
 * 「元のタブへ」は `bringToFrontScript`、「全部止めて終わる」の確認と頼みは `stopHubScript`、
 * 部屋の追加・停止・起こし直し・ログを開くは `roomActionScript`、作業ツリーの削除は `worktreeRemoveScript`、作業ツリーの様子の読み直しは `worktreeStateScript`。
 */
export function roomGridScript(
  rooms: readonly Room[],
  page: {
    readonly bringToFrontHref?: string
    readonly stopAll: HubStopAll
    readonly actions: HubRoomActions
  },
): string {
  return `  const gridKeyMessageKind = ${JSON.stringify(GRID_KEY_MESSAGE_KIND)};
  const toggleMessageKind = ${JSON.stringify(GRID_TOGGLE_MESSAGE_KIND)};
  const roomReadyMessageKind = ${JSON.stringify(GRID_ROOM_READY_MESSAGE_KIND)};
  const roomStatusMessageKind = ${JSON.stringify(GRID_ROOM_STATUS_MESSAGE_KIND)};
  const roomExpandedMessageKind = ${JSON.stringify(GRID_ROOM_EXPANDED_MESSAGE_KIND)};
  const jumpAwaitingCommand = ${JSON.stringify(GRID_JUMP_AWAITING_COMMAND)};
  const optionDoubleTapMs = ${String(OPTION_DOUBLE_TAP_MS)};
  const ports = ${JSON.stringify(rooms.map((room) => room.port))};
${roomViewScript()}
  const cells = ports.map((port) => document.querySelector(".room[data-port='" + port + "']"));
  const rows = ports.map((port) => document.querySelector(".sidebar-row[data-port='" + port + "'] > .room-row"));
  const switchButtons = [...document.querySelectorAll(".grid-switch button")];
  const frames = cells.map((cell) => cell.querySelector("iframe"));
  const readyFrames = new Set();
${roomStatusScript()}
${awaitingJumpScript()}
  let state = readSavedView(ports);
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
    document.querySelectorAll(".room-menu:popover-open").forEach((menu) => menu.hidePopover());
    const selected = ports.indexOf(state.room);
    const open = state.view !== "grid";
    document.body.dataset.view = state.view;
    cells.forEach((cell, index) => cell.toggleAttribute("data-selected", open && index === selected));
    rows.forEach((row, index) => row.setAttribute("aria-pressed", String(open && index === selected)));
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
  function jumpToAwaiting() {
    const port = nextAwaitingPort(ports, state.room);
    if (port !== "none") input("jump", port);
  }
  if (state.view !== "grid") paint();
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : undefined;
    const button = target?.closest("button");
    if (button === null || button === undefined) return;
    const port = Number(button.closest("[data-port]")?.dataset.port);
    if (button.classList.contains("room-row") || button.classList.contains("room-menu-open")) input("row", port);
    else if (button.classList.contains("jump-awaiting")) jumpToAwaiting();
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
    if (event.code === "KeyA" && event.ctrlKey && event.altKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault();
      jumpToAwaiting();
      return;
    }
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
      rows[index].classList.add("is-key-ready");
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
    if (event.data?.kind === gridKeyMessageKind && event.data.command === jumpAwaitingCommand) {
      jumpToAwaiting();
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
${bringToFrontScript(page.bringToFrontHref)}
${stopHubScript(page.stopAll)}
${roomActionScript(page.actions)}
${worktreeRemoveScript(page.actions)}
${worktreeStateScript(page.actions.key)}
${roomMenuScript()}
${roomDigestScript()}
${listWidthScript()}
${listResizerScript()}
  function markPageHidden() {
    document.body.classList.toggle("is-page-hidden", document.visibilityState === "hidden");
  }
  markPageHidden();
  document.addEventListener("visibilitychange", markPageHidden);`
}
