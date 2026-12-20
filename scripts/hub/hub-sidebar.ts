// ハブのページの左のサイドバーの HTML を組む。頭（名前・再読み込み・格子｜一覧）・リポジトリの群ごとの行・下端（部屋の数・全部止めて終わる）・幅のつまみ。

import { escapeHtml } from "../../src/shared/utils/escape-html.ts"
import type { Room } from "./room-grid.ts"
import type { NumberedRoom, RoomGroup } from "./room-group.ts"
import { roomDetail, roomPlace } from "./room-label.ts"
import type { HubStopAll } from "./stop-hub-script.ts"

const HUB_NAME = "tsukumo-hub"

const OTHER_GROUP_LABEL = "ほかのディレクトリ"

/**
 * サイドバー。行の字（顔・進行・セリフ・状態の語）は部屋から届いたものをスクリプトが入れるので、HTML には空の置き場だけを置く。
 * 部屋が0件のときは切り替えを出さず、下端とつまみは出す。
 * 下端の「起こした」は `stopAll.roomPorts` にある部屋（「全部止めて終わる」が止める部屋）、「外」はそれ以外。
 */
export function hubSidebarHtml(
  groups: readonly RoomGroup[],
  page: {
    readonly reloadHref: string
    readonly bringToFrontHref?: string
    readonly stopAll: HubStopAll
  },
): string {
  const canBringToFront = page.bringToFrontHref !== undefined
  const rooms = groups.flatMap((group) => group.rooms)
  const spawnedCount = rooms.filter(({ room }) => page.stopAll.roomPorts.includes(room.port)).length
  const switchHtml =
    rooms.length > 0
      ? `<div class="sidebar-tools"><span class="grid-switch"><button type="button" data-view="grid" aria-pressed="true" title="格子（⌥ を2度押し・⌃⌥0）">格子</button><button type="button" data-view="list" aria-pressed="false" title="一覧（⌥ を2度押し）">一覧</button></span></div>`
      : ""
  return `<aside class="hub-sidebar" id="hub-sidebar" aria-label="部屋">
<div class="sidebar-head">
<div class="sidebar-brand"><span class="sidebar-mark" aria-hidden="true">◫</span><span class="sidebar-name">${escapeHtml(HUB_NAME)}</span><a class="room-grid-reload" href="${escapeHtml(page.reloadHref)}">再読み込み</a></div>
${switchHtml}
</div>
<div class="sidebar-body">
${groups.map((group) => roomGroupHtml(group, canBringToFront)).join("\n")}
</div>
<div class="sidebar-foot">
<span class="sidebar-count">起こした ${String(spawnedCount)}・外 ${String(rooms.length - spawnedCount)}</span>
<span class="stop-hub-result" role="status" hidden></span>
<button type="button" class="stop-hub">全部止めて終わる</button>
</div>
<div class="list-resizer" role="separator" aria-orientation="vertical" aria-controls="hub-sidebar" aria-label="サイドバーの幅" tabindex="0" title="ドラッグでサイドバーの幅を変える・ダブルクリックで元の幅"></div>
</aside>`
}

/** リポジトリの群1つ。見出しはリポジトリの名前とパスで、`other` は「ほかのディレクトリ」だけ。 */
function roomGroupHtml(group: RoomGroup, canBringToFront: boolean): string {
  const headHtml =
    group.kind === "repository"
      ? `<span class="room-group-name">${escapeHtml(group.repository.name)}</span><span class="room-group-path">${escapeHtml(group.repository.path)}</span>`
      : `<span class="room-group-name">${OTHER_GROUP_LABEL}</span>`
  const label = group.kind === "repository" ? group.repository.name : OTHER_GROUP_LABEL
  return `<section class="room-group" aria-label="${escapeHtml(label)}">
<h2 class="room-group-head">${headHtml}</h2>
<ol class="sidebar-rows">
${group.rooms.map((numbered) => roomRowHtml(numbered, canBringToFront)).join("\n")}
</ol>
</section>`
}

/**
 * 部屋の行1つ。`<li>` が操作の器で `data-port` を持ち、押して開く本体 `.room-row` と、兄弟の「⋯」・結果の置き場・
 * メニュー（`popover`）を並べる（ボタンを入れ子にしない）。
 * 顔・セリフ・進行・状態の語は部屋から届くまで空で隠す。
 */
function roomRowHtml({ number, room }: NumberedRoom, canBringToFront: boolean): string {
  const menuId = `room-menu-${String(room.port)}`
  const menuLabel = escapeHtml(`${room.name}の操作`)
  return `<li class="sidebar-row" data-kind="room" data-port="${String(room.port)}"><button type="button" class="room-row" aria-pressed="false" title="${escapeHtml(roomRowTitle(number, room))}">
<img class="row-face" alt="" hidden>
<span class="row-main">
<span class="row-head"><span class="room-number">${String(number)}</span><span class="row-name">${escapeHtml(room.name)}${roomPlaceHtml(room)}</span><span class="row-status" hidden></span></span>
<span class="row-progress" hidden><span class="row-track"></span><span class="row-line"><span class="row-position"></span><span class="row-phase"></span><span class="row-time"></span></span></span>
<span class="row-speech" hidden><span class="row-speaker"></span><span class="row-speech-text"></span></span>
</span>
</button><button type="button" class="row-more" popovertarget="${menuId}" aria-haspopup="menu" aria-label="${menuLabel}">⋯</button><span class="row-result" role="status" hidden></span>
<div class="room-menu" id="${menuId}" popover role="menu" aria-label="${menuLabel}">${roomMenuGroupsHtml(roomMenuGroups(number, room, canBringToFront))}</div></li>`
}

type RoomMenuItem = {
  readonly className: string
  readonly label: string
  readonly shortcut?: string
}

/** メニューの見出しつきの組。項目の無い組は見出しごと出さない。 */
type RoomMenuGroup = {
  readonly heading: string
  readonly items: readonly RoomMenuItem[]
}

function roomMenuGroups(
  number: number,
  room: Room,
  canBringToFront: boolean,
): readonly RoomMenuGroup[] {
  return [
    {
      heading: `部屋 ${room.name}`,
      items: [
        {
          className: "room-menu-open",
          label: "開く",
          ...(number <= 9 ? { shortcut: `⌃⌥${String(number)}` } : {}),
        },
        ...(canBringToFront ? [{ className: "room-bring-to-front", label: "元のタブへ" }] : []),
      ],
    },
    { heading: `作業ツリー ${room.worktree ?? ""}`.trimEnd(), items: [] },
  ]
}

/** 項目は Tab の順に入れず（`tabindex="-1"`）、矢印キーで移る（`roomMenuScript`）。 */
function roomMenuGroupsHtml(groups: readonly RoomMenuGroup[]): string {
  return groups
    .filter((group) => group.items.length > 0)
    .map(
      (group) =>
        `<div class="room-menu-group" role="group" aria-label="${escapeHtml(group.heading)}"><div class="room-menu-heading" aria-hidden="true">${escapeHtml(group.heading)}</div>${group.items.map((item) => roomMenuItemHtml(item)).join("")}</div>`,
    )
    .join("")
}

function roomMenuItemHtml(item: RoomMenuItem): string {
  const shortcutHtml = item.shortcut === undefined ? "" : `<kbd>${escapeHtml(item.shortcut)}</kbd>`
  return `<button type="button" class="${item.className}" role="menuitem" tabindex="-1">${escapeHtml(item.label)}${shortcutHtml}</button>`
}

function roomPlaceHtml(room: Room): string {
  const place = roomPlace(room)
  return place === "" ? "" : `<span class="room-place">${escapeHtml(place)}</span>`
}

function roomRowTitle(number: number, room: Room): string {
  const keys = number <= 9 ? `格子で ${String(number)}・⌃⌥${String(number)}で開く` : "キーなし"
  return `${roomDetail(room)}（${keys}。番号の枠が破線の部屋は中継を持たない古い tsukumo で、中で打ったキーは格子に届かない）`
}
