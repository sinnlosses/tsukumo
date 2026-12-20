// 格子1枚ぶんの HTML を組む。

import { escapeHtml } from "../../src/shared/utils/escape-html.ts"
import { hubSidebarCss } from "./hub-sidebar-style.ts"
import { hubSidebarHtml } from "./hub-sidebar.ts"
import type { HubRoomActions } from "./room-action-script.ts"
import {
  addRoomDialogHtml,
  type HubAddRoom,
  roomConfirmDialogHtml,
  roomDialogCss,
  worktreeRemoveDialogHtml,
} from "./room-dialog.ts"
import { roomGridScript } from "./room-grid-script.ts"
import { roomGridCss } from "./room-grid-style.ts"
import {
  groupRooms,
  type NumberedRoom,
  type RepositoryWorktrees,
  roomsInNumberOrder,
} from "./room-group.ts"
import { roomDetail, roomPlace } from "./room-label.ts"
import type { RoomSlot } from "./room-slot.ts"
import type { HubStopAll } from "./stop-hub-script.ts"

const ROOM_GRID_TITLE = "tsukumo-hub"

/**
 * 格子1枚ぶんの HTML。`body` は左のサイドバー（`hubSidebarHtml`）と右の舞台 `.hub-stage` の2列で、
 * 舞台に動いている部屋のマスを `groupRooms` の番号の順に並べる（起動中・失敗の行はマスを持たない）。
 * 表示（格子・一覧・全面）は `body[data-view]` と選んだ `.room[data-selected]` をスクリプトが塗り、CSS はそれだけを見る。
 * 切り替えと行とマスの頭のボタンは、どれも `<button>` でリンク（`#` への移動）にしない —
 * Orca はページ内の移動でもページを読み直しに行くので、部屋を拾い直すことになる。
 * 「再読み込み」は同じ格子の URL（`reloadHref`。鍵込み）へのただのリンクで、読み込むたびにサーバが
 * 部屋を拾い直すので、ブラウザの再読み込みと同じ経路になる。
 * `bringToFrontHref`（鍵入り）があるときだけ、外の部屋のマスの頭に「元のタブへ」を出す。
 * 「全部止めて終わる」の確認と、部屋の追加・部屋の確認・作業ツリーの削除の `<dialog>` は `body` の直下に置く。
 * `removableWorktrees` は削除の項目を出す作業ツリーのパスで、サイドバーへそのまま渡る。
 * スクリプトの振る舞いは `roomGridScript`。
 */
export function buildRoomGridHtml(
  slots: readonly RoomSlot[],
  page: {
    readonly reloadHref: string
    readonly bringToFrontHref?: string
    readonly stopAll: HubStopAll
    readonly actions: HubRoomActions
    readonly addRoom: HubAddRoom
    readonly repositories: readonly RepositoryWorktrees[]
    readonly removableWorktrees: readonly string[]
  },
): string {
  const canBringToFront = page.bringToFrontHref !== undefined
  const groups = groupRooms(slots, page.repositories)
  const numbered = roomsInNumberOrder(groups)
  const stageHtml =
    numbered.length > 0
      ? `<div class="room-grid">
${numbered.map((room) => roomCellHtml(room, canBringToFront)).join("\n")}
</div>`
      : `<p class="room-grid-empty">並べる部屋が無い（所在を書いた動いている tsukumo が見つからなかった）</p>`
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>${escapeHtml(ROOM_GRID_TITLE)}</title>
<style>
${roomGridCss()}
${hubSidebarCss()}
${roomDialogCss()}
</style>
</head>
<body data-view="grid">
${hubSidebarHtml(groups, page)}
<main class="hub-stage">
${stageHtml}
</main>
<dialog class="stop-hub-dialog" aria-labelledby="stop-hub-title">
<h2 id="stop-hub-title">全部止めて終わる</h2>
<p class="stop-hub-message"></p>
<div class="stop-hub-actions"><button type="button" class="stop-hub-cancel" autofocus>キャンセル</button><button type="button" class="stop-hub-confirm">全部止めて終わる</button></div>
</dialog>
${addRoomDialogHtml(page.addRoom)}
${roomConfirmDialogHtml()}
${worktreeRemoveDialogHtml()}
<script>
${roomGridScript(
  numbered.map(({ room }) => room),
  page,
)}
</script>
</body>
</html>
`
}

/**
 * 部屋1つぶんの `<section>`。見出しに番号と、部屋の名前・作業ツリー名を出す。部屋の状態はサイドバーの行にだけ出す。
 * ブランチは作業ツリー名と違うときだけ出し、ポートは title にだけ載せる。
 * 「開く」「全面に広げる」「一覧に戻る」は、どれを見せるかを CSS が `data-view` と `data-selected` で決める。
 */
function roomCellHtml({ number, room, owner }: NumberedRoom, canBringToFront: boolean): string {
  const place = roomPlace(room)
  const placeHtml = place === "" ? "" : `<span class="room-place">${escapeHtml(place)}</span>`
  const bringToFrontHtml =
    canBringToFront && owner.kind === "external"
      ? `<span class="room-bring-to-front-result" role="status" hidden></span><button type="button" class="room-action room-bring-to-front">元のタブへ</button>`
      : ""
  return `<section class="room" data-port="${String(room.port)}">
<h2><span class="room-number">${String(number)}</span><button type="button" class="room-title" title="${escapeHtml(roomDetail(room))}"><span class="room-name">${escapeHtml(room.name)}</span>${placeHtml}</button>${bringToFrontHtml}<button type="button" class="room-action room-open">開く</button><button type="button" class="room-action room-expand">全面に広げる</button><button type="button" class="room-action room-collapse">一覧に戻る</button></h2>
<div class="room-frame"><iframe src="${escapeHtml(room.url)}"></iframe></div>
</section>`
}
