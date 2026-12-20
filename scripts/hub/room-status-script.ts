// 格子のページの script に差す、部屋から届く状態の語の受け取りと描き込みの断片。
// 主の script の `ports`・`rows`・`state` と、答え待ちの断片（`awaitingJumpScript`）の `drawAwaitingJump` を使い、`rows` の宣言より後ろに差す。

import { ROOM_STATUS_MARKS } from "../../src/browser/components/page/conversation/domain/room-status.ts"
import type { RoomStatus } from "../../src/browser/lib/grid-key.ts"

/** その部屋を開いていないあいだにこの語から `ENDED_ROOM_STATUSES` の語へ替わった部屋だけ、終わった語を出す。 */
const OPEN_ROOM_STATUSES = ["awaiting-answer", "working"] as const satisfies readonly RoomStatus[]

/** その部屋を開いていないあいだに替わったときだけ出し、開いたら外す語。 */
const ENDED_ROOM_STATUSES = ["done", "stopped"] as const satisfies readonly RoomStatus[]

/**
 * 部屋が `GRID_ROOM_STATUS_MESSAGE_KIND` で渡す状態の語は、`receiveRoomStatus` がサイドバーの行の `.row-status` にだけ、
 * 語と `data-status` と記号の `data-mark`（`ROOM_STATUS_MARKS`）で出す。
 * 完了・止めたは、その部屋を開いていないあいだに作業中か答え待ちから替わったときだけ出し、開いたら（`acknowledgeRoom`）外す。
 * 同じ語が届き直しても何も変えない（部屋の読み直しで印を消さない）。
 * 語と未読の印は部屋の port ごとにタブの sessionStorage に写し、格子を読み直したあとに戻す。
 */
export function roomStatusScript(): string {
  return `  const roomStatusMarks = ${JSON.stringify(ROOM_STATUS_MARKS)};
  const openRoomStatuses = new Set(${JSON.stringify(OPEN_ROOM_STATUSES)});
  const endedRoomStatuses = new Set(${JSON.stringify(ENDED_ROOM_STATUSES)});
  const roomStatusesKey = "tsukumo-hub-room-statuses";
  const roomStatuses = readSavedRoomStatuses();
  roomStatuses.forEach((_, index) => drawRoomStatus(index));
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
    drawAwaitingJump();
  }
  function drawRoomStatus(index) {
    const { status, endedWhileCollapsed } = roomStatuses[index];
    const shown = status !== "none" && (!endedRoomStatuses.has(status) || endedWhileCollapsed);
    const label = rows[index].querySelector(".row-status");
    if (shown) {
      label.textContent = roomStatusMarks[status].label;
      label.dataset.status = status;
      label.dataset.mark = roomStatusMarks[status].mark;
    } else {
      label.textContent = "";
      delete label.dataset.status;
      delete label.dataset.mark;
    }
    label.hidden = !shown;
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
  }`
}
