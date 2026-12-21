// ハブのページの左のサイドバーの HTML を組む。頭（印・答え待ち・格子｜一覧・追加・読み直し）・リポジトリの群ごとの行・下端（部屋の数・全部止めて終わる）・幅のつまみ。

import { basename } from "node:path"

import { ROOM_STATUS_MARKS } from "../../src/browser/domain/room-status-mark.ts"
import { homeShortenedPath } from "../../src/server/adapter/tsukumo-home.ts"
import { escapeHtml } from "../../src/shared/utils/escape-html.ts"
import type { HubAddRoom } from "./room-dialog.ts"
import type { Room } from "./room-grid.ts"
import {
  type GroupRow,
  groupRows,
  type GroupWorktree,
  type NumberedRoom,
  type RoomGroup,
} from "./room-group.ts"
import { roomDetail, roomPlace } from "./room-label.ts"
import { FAILED_REASONS, type RoomOwner, type RowOnlySlot, STARTING_STEPS } from "./room-slot.ts"
import type { HubStopAll } from "./stop-hub-script.ts"
import type { RepositoryWorktree, WorktreeLane } from "./worktree-list.ts"

const HUB_NAME = "tsukumo-hub"

const AWAITING = ROOM_STATUS_MARKS["awaiting-answer"]

const OTHER_GROUP_LABEL = "ほかのディレクトリ"

/** 作業ツリーの様子（差・未コミット・着手中のタスク）の置き場。字は `worktreeStateScript` が入れる。 */
const WORKTREE_STATE_HTML = `<span class="worktree-state" hidden></span>`

const EXTERNAL_ROOM_TITLE = "ハブが起こしていない部屋。止める操作は出さない"

/** 行を組むのに要る、ページ全体で同じもの。`removeItems` は消せる作業ツリーのパスごとの削除の項目。 */
type RowContext = {
  readonly canBringToFront: boolean
  readonly removeItems: ReadonlyMap<string, RoomMenuItem>
}

/**
 * サイドバー。行の字（顔・進行・セリフ・状態の語）は部屋から届いたものをスクリプトが入れるので、HTML には空の置き場だけを置く。
 * 部屋が0件のときは切り替えを出さず、「＋」と「↻」と下端とつまみは出す。
 * 下端の「起こした」「外」は部屋の持ち主で数える。
 * 削除の項目は `removableWorktrees` にある作業ツリーの行にだけ出す。
 */
export function hubSidebarHtml(
  groups: readonly RoomGroup[],
  page: {
    readonly reloadHref: string
    readonly bringToFrontHref?: string
    readonly stopAll: HubStopAll
    readonly removableWorktrees: readonly string[]
    readonly addRoom: Pick<HubAddRoom, "home">
  },
): string {
  const context: RowContext = {
    canBringToFront: page.bringToFrontHref !== undefined,
    removeItems: worktreeRemoveItems(groups, page.removableWorktrees, page.addRoom.home),
  }
  const rooms = groups.flatMap((group) => group.rooms)
  const spawnedCount = rooms.filter(({ owner }) => owner.kind === "spawned").length
  const switchHtml =
    rooms.length > 0
      ? `<span class="grid-switch"><button type="button" data-view="grid" aria-pressed="true" title="格子（⌥ を2度押し・⌃⌥0）">格子</button><button type="button" data-view="list" aria-pressed="false" title="一覧（⌥ を2度押し）">一覧</button></span>`
      : ""
  return `<aside class="hub-sidebar" id="hub-sidebar" aria-label="部屋">
<div class="sidebar-head">
<span class="sidebar-mark" role="img" aria-label="${HUB_NAME}" title="${HUB_NAME}">◫</span><button type="button" class="jump-awaiting" title="${AWAITING.label}の部屋へ移る（⌃⌥A）" aria-label="${AWAITING.label}" hidden><span class="jump-mark" aria-hidden="true">${AWAITING.mark}</span><span class="jump-label">${AWAITING.label}</span> <span class="jump-count">0</span></button>${switchHtml}<button type="button" class="add-room" title="部屋を追加" aria-label="部屋を追加">＋</button><a class="room-grid-reload" href="${escapeHtml(page.reloadHref)}" title="再読み込み" aria-label="再読み込み">↻</a>
</div>
<div class="sidebar-body">
${groups.map((group, index) => roomGroupHtml(group, index, context)).join("\n")}
</div>
<div class="sidebar-foot">
<span class="sidebar-count">起こした ${String(spawnedCount)}・外 ${String(rooms.length - spawnedCount)}</span>
<span class="stop-hub-result" role="status" hidden></span>
<button type="button" class="stop-hub">全部止めて終わる</button>
</div>
<div class="list-resizer" role="separator" aria-orientation="vertical" aria-controls="hub-sidebar" aria-label="サイドバーの幅" tabindex="0" title="ドラッグでサイドバーの幅を変える・ダブルクリックで元の幅"></div>
</aside>`
}

/** 消せる作業ツリーの削除が、ハブが起こした部屋か起動中の行を止めるか。同じ作業ツリーの行はどれも同じ語になる。 */
export function worktreeRemovalOf({ rooms, rowOnly }: GroupWorktree): "remove" | "stop-and-remove" {
  return rooms.some(({ owner }) => owner.kind === "spawned") ||
    rowOnly.some(({ kind }) => kind === "starting")
    ? "stop-and-remove"
    : "remove"
}

/** 失敗の行の説明。準備の失敗は個別の理由を添える。 */
export function failedRowNote(slot: Extract<RowOnlySlot, { readonly kind: "failed" }>): string {
  const { detail } = FAILED_REASONS[slot.reason]
  return slot.message === undefined ? detail : `${detail}（${slot.message}）`
}

/**
 * 消せる作業ツリーごとの削除の項目。語は作業ツリーごとに決め、ハブが起こした部屋か起動中の行があれば部屋を止める語にするので、同じ作業ツリーの行はどれも同じ語になる。
 * 項目はダイアログの題と導入文に入れる名前と、`~` にしたパスを data 属性に持つ。
 */
function worktreeRemoveItems(
  groups: readonly RoomGroup[],
  removable: readonly string[],
  home: string,
): ReadonlyMap<string, RoomMenuItem> {
  return new Map(
    groups
      .flatMap((group) => group.worktrees)
      .filter(({ path }) => removable.includes(path))
      .map((worktree): [string, RoomMenuItem] => [
        worktree.path,
        {
          className: "worktree-remove",
          label:
            worktreeRemovalOf(worktree) === "stop-and-remove"
              ? "部屋を止めて作業ツリーを削除…"
              : "作業ツリーを削除…",
          data: {
            "worktree-name": basename(worktree.path),
            "worktree-place": homeShortenedPath(worktree.path, home),
          },
        },
      ]),
  )
}

/**
 * リポジトリの群1つ。見出しはリポジトリの名前と部屋の数とそのリポジトリに作業ツリーを作る「＋」で、パスは title に入れる。`other` は「ほかのディレクトリ」と部屋の数だけ。
 * 部屋の無い行のメニューの id は群と行の位置から作り、ページの中で重ならないようにする。
 */
function roomGroupHtml(group: RoomGroup, groupIndex: number, context: RowContext): string {
  const countHtml = `<span class="room-group-count">${String(group.rooms.length)}部屋</span>`
  const headHtml =
    group.kind === "repository"
      ? `<span class="room-group-name">${escapeHtml(group.repository.name)}</span>${countHtml}<button type="button" class="worktree-create" data-repository="${escapeHtml(group.repository.path)}" title="このリポジトリに作業ツリーを作る" aria-label="${escapeHtml(group.repository.name)}に作業ツリーを作る">＋</button>`
      : `<span class="room-group-name">${OTHER_GROUP_LABEL}</span>${countHtml}`
  const headTitle =
    group.kind === "repository" ? ` title="${escapeHtml(group.repository.path)}"` : ""
  const label = group.kind === "repository" ? group.repository.name : OTHER_GROUP_LABEL
  const rows = groupRows(group).map((row, rowIndex) =>
    groupRowHtml(row, `worktree-menu-${String(groupIndex)}-${String(rowIndex)}`, context),
  )
  return `<section class="room-group" aria-label="${escapeHtml(label)}">
<h2 class="room-group-head"${headTitle}>${headHtml}</h2>
<ol class="sidebar-rows">
${rows.join("\n")}
</ol>
</section>`
}

function groupRowHtml(row: GroupRow, menuId: string, context: RowContext): string {
  const worktreeItems = (path?: string): readonly RoomMenuItem[] => {
    const item = path === undefined ? undefined : context.removeItems.get(path)
    return item === undefined ? [] : [item]
  }
  switch (row.kind) {
    case "room":
      return roomRowHtml(
        row.numbered,
        context.canBringToFront,
        worktreeItems(row.worktreePath),
        row.worktreePath,
      )
    case "row-only":
      return rowOnlyRowHtml(row.slot, worktreeItems(row.worktreePath), row.worktreePath)
    case "roomless":
      return roomlessRowHtml(row.worktree, menuId, worktreeItems(row.worktree.path))
    case "lane":
      return laneRowHtml(row.worktree, row.lane)
  }
}

/**
 * レーンの作業ツリーの行。持ち主が tw なので操作とメニューを持たない。
 * 着手の記録が無いレーン（`LEFTOVER`）には「解放待ち」を添える。
 */
function laneRowHtml(worktree: RepositoryWorktree, lane: WorktreeLane): string {
  const notes = [...(lane.state === "LEFTOVER" ? ["解放待ち"] : []), "tw が管理"].join("・")
  return `<li class="sidebar-row lane-row" data-kind="lane" data-lane-task="${escapeHtml(lane.task)}" title="${escapeHtml(worktree.path)}">↳ レーン ${escapeHtml(lane.task)} <span class="lane-note">${escapeHtml(basename(worktree.path))}・${notes}</span></li>`
}

/**
 * 部屋の無い作業ツリーの行。番号と顔を持たず、押して開くボタンでもない。
 * 破線の丸の印・名前・「部屋なし」・様子の置き場・「起こす」を1行に並べ、全文は行の title（パス。様子は `worktreeStateScript` が足す）で読む。
 * 「起こす」は追加の口へこの作業ツリーのパス（`data-worktree-path`）を送る。
 * 「⋯」とメニューは削除の項目（`worktreeItems`）があるときだけ持つ。
 */
function roomlessRowHtml(
  worktree: RepositoryWorktree,
  menuId: string,
  worktreeItems: readonly RoomMenuItem[],
): string {
  const name = basename(worktree.path)
  const branch =
    worktree.branch === undefined || worktree.branch === name ? "" : ` ・ ${worktree.branch}`
  const menuHtml =
    worktreeItems.length === 0
      ? `<span class="row-result" role="status" hidden></span>`
      : rowMenuHtml(menuId, escapeHtml(`${name}の操作`), [
          { heading: `作業ツリー ${name}`, items: worktreeItems },
        ])
  return `<li class="sidebar-row" data-kind="roomless" data-worktree-path="${escapeHtml(worktree.path)}" title="${escapeHtml(worktree.path)}"><div class="slot-row roomless-row">
<span class="free-mark" aria-hidden="true"></span><span class="row-name">${escapeHtml(name)}</span><span class="room-place">部屋なし${escapeHtml(branch)}</span>${WORKTREE_STATE_HTML}<button type="button" class="worktree-start">起こす</button>
</div>${menuHtml}</li>`
}

/**
 * 部屋の行1つ。`<li>` が操作の器で `data-port` を持ち、押して開く本体 `.room-row` と、兄弟の「⋯」・結果の置き場・
 * メニュー（`popover`）を並べる（ボタンを入れ子にしない）。
 * ハブが起こした部屋の器だけが、操作の宛先の子の番号 `data-child` と、確認の文に使う `data-room`・`data-worktree` を持つ。
 * 顔・セリフ・進行・状態の語は部屋から届くまで空で隠す。外の部屋は状態の語の前に「外」の印を出す。
 */
function roomRowHtml(
  numbered: NumberedRoom,
  canBringToFront: boolean,
  worktreeItems: readonly RoomMenuItem[],
  worktreePath?: string,
): string {
  const { number, room, owner } = numbered
  const menuId = `room-menu-${String(room.port)}`
  const menuLabel = escapeHtml(`${room.name}の操作`)
  const ownerHtml =
    owner.kind === "spawned"
      ? {
          attributes: ` data-child="${String(owner.child.index)}" data-room="${escapeHtml(room.name)}" data-worktree="${escapeHtml(room.worktree ?? room.cwd)}"`,
          mark: "",
        }
      : {
          attributes: "",
          mark: `<span class="row-external" title="${EXTERNAL_ROOM_TITLE}">外</span>`,
        }
  return `<li class="sidebar-row" data-kind="room" data-port="${String(room.port)}"${worktreePath === undefined ? "" : ` data-worktree-path="${escapeHtml(worktreePath)}"`}${ownerHtml.attributes}><button type="button" class="room-row" aria-pressed="false" title="${escapeHtml(roomRowTitle(number, room))}">
<img class="row-face" alt="" hidden>
<span class="row-main">
<span class="row-head"><span class="room-number">${String(number)}</span><span class="row-name">${escapeHtml(room.name)}${roomPlaceHtml(room)}</span>${ownerHtml.mark}<span class="row-status" hidden></span></span>
${worktreePath === undefined ? "" : WORKTREE_STATE_HTML}
<span class="row-progress" hidden><span class="row-track"></span><span class="row-line"><span class="row-position"></span><span class="row-phase"></span><span class="row-time"></span></span></span>
<span class="row-speech" hidden><span class="row-speaker"></span><span class="row-speech-text"></span></span>
</span>
</button>${rowMenuHtml(menuId, menuLabel, roomMenuGroups(numbered, canBringToFront, worktreeItems))}</li>`
}

/**
 * 起動中・失敗の行1つ。番号を持たず、本体は押して開くボタンにしない。`data-child` が操作の宛先の子の番号。
 * 起動中の行は段の字を、失敗の行は理由（準備の失敗は個別の理由を添える）の下に「ログを開く」を出す。
 * 起こし直せない失敗（準備の失敗）のメニューは「起こし直す」を出さない。
 */
function rowOnlyRowHtml(
  slot: RowOnlySlot,
  worktreeItems: readonly RoomMenuItem[],
  worktreePath?: string,
): string {
  const status =
    slot.kind === "starting"
      ? { label: "起動中", note: STARTING_STEPS[slot.step], mark: "", logHtml: "" }
      : {
          label: FAILED_REASONS[slot.reason].status,
          note: failedRowNote(slot),
          mark: ROOM_STATUS_MARKS.failed.mark,
          logHtml: `<button type="button" class="row-log room-log">ログを開く</button>`,
        }
  const dismissItems = [LOG_ITEM, { className: "room-dismiss", label: "行を消す" }]
  const menuItems: readonly RoomMenuItem[] =
    slot.kind === "starting"
      ? [LOG_ITEM, { className: "room-stop", label: "止める" }]
      : FAILED_REASONS[slot.reason].restartable
        ? [RESTART_ITEM, ...dismissItems]
        : dismissItems
  return `<li class="sidebar-row" data-kind="${slot.kind}" data-child="${String(slot.index)}"${worktreePath === undefined ? "" : ` data-worktree-path="${escapeHtml(worktreePath)}"`}><div class="slot-row" title="${escapeHtml(slot.cwd)}">
<span class="row-main">
<span class="row-head"><span class="row-name">${escapeHtml(slot.worktree)}</span><span class="row-status" data-status="${slot.kind}" data-mark="${status.mark}">${status.label}</span></span>
<span class="row-note">${escapeHtml(status.note)}</span>${status.logHtml}
</span>
</div>${rowMenuHtml(`room-menu-child-${String(slot.index)}`, escapeHtml(`${slot.worktree}の操作`), [{ heading: `作業ツリー ${slot.worktree}`, items: [...menuItems, ...worktreeItems] }])}</li>`
}

/** 行の「⋯」と結果の置き場とメニュー。`menuLabel` はエスケープ済みの字。 */
function rowMenuHtml(menuId: string, menuLabel: string, groups: readonly RoomMenuGroup[]): string {
  return `<button type="button" class="row-more" popovertarget="${menuId}" aria-haspopup="menu" aria-label="${menuLabel}">⋯</button><span class="row-result" role="status" hidden></span>
<div class="room-menu" id="${menuId}" popover role="menu" aria-label="${menuLabel}">${roomMenuGroupsHtml(groups)}</div>`
}

/** `data` は項目に付ける data 属性（名前は `data-` を外した形）。 */
type RoomMenuItem = {
  readonly className: string
  readonly label: string
  readonly shortcut?: string
  readonly data?: Readonly<Record<string, string>>
}

/** メニューの見出しつきの組。項目の無い組は見出しごと出さない。 */
type RoomMenuGroup = {
  readonly heading: string
  readonly items: readonly RoomMenuItem[]
}

const RESTART_ITEM = { className: "room-restart", label: "起こし直す" } satisfies RoomMenuItem

const LOG_ITEM = { className: "room-log", label: "ログを開く" } satisfies RoomMenuItem

/**
 * 持ち主で項目を分ける。止める・起こし直す・ログを開くの宛先は子の番号なので、ハブが起こした部屋だけに出す。
 * ハブの子は自分のタブを持たない（`TSUKUMO_OPEN_VIEW=0`）ので、「元のタブへ」は外の部屋だけ。
 * 「作業ツリー」の組は削除の項目（`worktreeItems`）だけを持つ。
 */
function roomMenuGroups(
  { number, room, owner }: NumberedRoom,
  canBringToFront: boolean,
  worktreeItems: readonly RoomMenuItem[],
): readonly RoomMenuGroup[] {
  const open: RoomMenuItem = {
    className: "room-menu-open",
    label: "開く",
    ...(number <= 9 ? { shortcut: `⌃⌥${String(number)}` } : {}),
  }
  return [
    {
      heading: `部屋 ${room.name}`,
      items: ownerMenuItems(owner, open, canBringToFront),
    },
    { heading: `作業ツリー ${room.worktree ?? ""}`.trimEnd(), items: worktreeItems },
  ]
}

function ownerMenuItems(
  owner: RoomOwner,
  open: RoomMenuItem,
  canBringToFront: boolean,
): readonly RoomMenuItem[] {
  switch (owner.kind) {
    case "external":
      return [
        open,
        ...(canBringToFront ? [{ className: "room-bring-to-front", label: "元のタブへ" }] : []),
      ]
    case "spawned":
      return [open, RESTART_ITEM, LOG_ITEM, { className: "room-stop", label: "部屋を止める…" }]
  }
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
  const dataHtml = Object.entries(item.data ?? {})
    .map(([name, value]) => ` data-${name}="${escapeHtml(value)}"`)
    .join("")
  return `<button type="button" class="${item.className}" role="menuitem" tabindex="-1"${dataHtml}>${escapeHtml(item.label)}${shortcutHtml}</button>`
}

function roomPlaceHtml(room: Room): string {
  const place = roomPlace(room)
  return place === "" ? "" : `<span class="room-place">${escapeHtml(place)}</span>`
}

function roomRowTitle(number: number, room: Room): string {
  const keys = number <= 9 ? `格子で ${String(number)}・⌃⌥${String(number)}で開く` : "キーなし"
  return `${roomDetail(room)}（${keys}。番号の枠が破線の部屋は中継を持たない古い tsukumo で、中で打ったキーは格子に届かない）`
}
