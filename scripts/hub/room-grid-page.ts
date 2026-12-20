// 格子1枚ぶんの HTML を組む。

import { escapeHtml } from "../../src/shared/utils/escape-html.ts"
import { roomGridScript } from "./room-grid-script.ts"
import { roomGridCss } from "./room-grid-style.ts"
import type { Room } from "./room-grid.ts"
import type { HubStopAll } from "./stop-hub-script.ts"

const ROOM_GRID_TITLE = "tsukumo-hub"

/**
 * 格子1枚ぶんの HTML。表示（格子・一覧・全面）は `body[data-view]` と選んだ `.room[data-selected]` を
 * スクリプトが塗り、CSS はそれだけを見る。切り替えと札と行とマスの頭のボタンは、どれも `<button>` で
 * リンク（`#` への移動）にしない — Orca はページ内の移動でもページを読み直しに行くので、部屋を拾い直すことになる。
 *
 * 部屋には並びの順に 1 始まりの番号を振り、上端に浮かぶコントローラーに「格子｜一覧」の切り替えと番号の札を並べる。
 * 一覧の行の字は部屋から届いたものをスクリプトが入れるので、HTML には空の置き場だけを置く。
 * 一覧と選んだ部屋のあいだに、一覧の幅を変えるつまみ（`.list-resizer`）を置く。
 * 部屋が0件のときは切り替えも札もつまみも出さない。
 * 「再読み込み」は同じ格子の URL（`reloadHref`。鍵込み）へのただのリンクで、読み込むたびにサーバが
 * 部屋を拾い直すので、ブラウザの再読み込みと同じ経路になる。全面のあいだは出さない。
 * `bringToFrontHref`（鍵入り）があるときだけ、各マスの頭に「元のタブへ」を出す。
 * コントローラーの端（「再読み込み」の後ろ）に「全部止めて終わる」を置き、確認の `<dialog>` を開く。部屋が0件でも出す。
 * スクリプトの振る舞いは `roomGridScript`。
 */
export function buildRoomGridHtml(
  rooms: readonly Room[],
  page: {
    readonly reloadHref: string
    readonly bringToFrontHref?: string
    readonly stopAll: HubStopAll
  },
): string {
  const canBringToFront = page.bringToFrontHref !== undefined
  const hasRooms = rooms.length > 0
  const cells = hasRooms
    ? rooms.map((room, index) => roomCellHtml(room, index + 1, canBringToFront)).join("\n")
    : `<p class="room-grid-empty">並べる部屋が無い（所在を書いた動いている tsukumo が見つからなかった）</p>`
  const switchHtml = hasRooms
    ? `<span class="grid-switch"><button type="button" data-view="grid" aria-pressed="true" title="格子（⌥ を2度押し・⌃⌥0）">格子</button><button type="button" data-view="list" aria-pressed="false" title="一覧（⌥ を2度押し）">一覧</button></span>`
    : ""
  const padsHtml = rooms
    .map(
      (room, index) =>
        `<button type="button" class="grid-pad" data-port="${String(room.port)}" aria-pressed="false" title="${escapeHtml(`${roomDetail(room)}（${index < 9 ? `格子で ${String(index + 1)}・⌃⌥${String(index + 1)}で開く` : "キーなし"}。枠が破線の部屋は中継を持たない古い tsukumo で、中で打ったキーは格子に届かない）`)}">${String(index + 1)}</button>`,
    )
    .join("\n")
  const hintHtml = hasRooms
    ? `<span class="grid-hint">番号で部屋を開く・<kbd>⌥⌥</kbd>で格子と一覧を往復</span>`
    : ""
  const listResizerHtml = hasRooms
    ? `<div class="list-resizer" role="separator" aria-orientation="vertical" aria-controls="room-list" aria-label="一覧の幅" tabindex="0" title="ドラッグで一覧の幅を変える・ダブルクリックで元の幅"></div>`
    : ""
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>${escapeHtml(ROOM_GRID_TITLE)}</title>
<style>
${roomGridCss()}
</style>
</head>
<body data-view="grid">
<nav class="grid-controller" aria-label="部屋の切り替え">
<span class="grid-grip" title="ドラッグで動かす" aria-hidden="true">⠿</span>
${switchHtml}
${padsHtml}
${hintHtml}
<span class="grid-end">
<a class="room-grid-reload" href="${escapeHtml(page.reloadHref)}">再読み込み</a>
<span class="stop-hub-result" role="status" hidden></span>
<button type="button" class="stop-hub">全部止めて終わる</button>
</span>
</nav>
<dialog class="stop-hub-dialog" aria-labelledby="stop-hub-title">
<h2 id="stop-hub-title">全部止めて終わる</h2>
<p class="stop-hub-message"></p>
<div class="stop-hub-actions"><button type="button" class="stop-hub-cancel" autofocus>キャンセル</button><button type="button" class="stop-hub-confirm">全部止めて終わる</button></div>
</dialog>
<ol class="room-list" id="room-list">
${rooms.map((room, index) => roomRowHtml(room, index + 1)).join("\n")}
</ol>
${listResizerHtml}
<div class="room-grid">
${cells}
</div>
<script>
${roomGridScript(rooms, page)}
</script>
</body>
</html>
`
}

/** 一覧の行1つ。顔・セリフ・進行は部屋から届くまで空で隠す。 */
function roomRowHtml(room: Room, number: number): string {
  const place = roomPlace(room)
  const placeHtml = place === "" ? "" : `<span class="room-place">${escapeHtml(place)}</span>`
  return `<li><button type="button" class="room-row" data-port="${String(room.port)}" aria-pressed="false" title="${escapeHtml(roomDetail(room))}">
<img class="row-face" alt="" hidden>
<span class="row-main">
<span class="row-head"><span class="room-number">${String(number)}</span><span class="row-name">${escapeHtml(room.name)}${placeHtml}</span><span class="room-status row-status" hidden></span></span>
<span class="row-progress" hidden><span class="row-track"></span><span class="row-line"><span class="row-position"></span><span class="row-phase"></span><span class="row-time"></span></span></span>
<span class="row-speech" hidden><span class="row-speaker"></span><span class="row-speech-text"></span></span>
</span>
</button></li>`
}

/**
 * 部屋1つぶんの `<section>`。見出しに番号・状態の語（届くまで隠す）と、部屋の名前・作業ツリー名を出す。
 * ブランチは作業ツリー名と違うときだけ出し、ポートは title にだけ載せる。
 * 「開く」「全面に広げる」「一覧に戻る」は、どれを見せるかを CSS が `data-view` と `data-selected` で決める。
 */
function roomCellHtml(room: Room, number: number, canBringToFront: boolean): string {
  const place = roomPlace(room)
  const placeHtml = place === "" ? "" : `<span class="room-place">${escapeHtml(place)}</span>`
  const bringToFrontHtml = canBringToFront
    ? `<span class="room-bring-to-front-result" role="status" hidden></span><button type="button" class="room-action room-bring-to-front" data-port="${String(room.port)}">元のタブへ</button>`
    : ""
  return `<section class="room" data-port="${String(room.port)}">
<h2><span class="room-number">${String(number)}</span><span class="room-status" hidden></span><button type="button" class="room-title" title="${escapeHtml(roomDetail(room))}"><span class="room-name">${escapeHtml(room.name)}</span>${placeHtml}</button>${bringToFrontHtml}<button type="button" class="room-action room-open">開く</button><button type="button" class="room-action room-expand">全面に広げる</button><button type="button" class="room-action room-collapse">一覧に戻る</button></h2>
<div class="room-frame"><iframe src="${escapeHtml(room.url)}"></iframe></div>
</section>`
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
