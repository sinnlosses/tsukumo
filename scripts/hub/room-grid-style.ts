// 格子のページの CSS。

import { HUB_STAGE_PADDING_PX, LIST_DEFAULT_WIDTH_CSS } from "./list-width-script.ts"

/**
 * 各マスの iframe を描く仮の大きさ（16:9）。ビューは幅 760px 以下で狭い画面の並びに切り替わる
 * （docs/requirements.md「画面レイアウト」）ので、マスの実寸で描かせずにこの大きさで広い画面として描かせ、
 * マスの幅まで縮めて見せる。
 */
const ROOM_FRAME_WIDTH_PX = 1600
const ROOM_FRAME_HEIGHT_PX = 900

/**
 * `<style>` の中身。`body` はサイドバー（幅 `--list-width`）と舞台 `.hub-stage` の2列の grid で、高さを窓に合わせ、
 * 格子のあいだは舞台だけが縦にスクロールする。全面のあいだはサイドバーを隠して舞台を1列にする。
 * 開いた部屋 `.room[data-selected]` は `position: fixed` で窓に対して置くので、舞台とその祖先に
 * `container-type`・`contain`・`transform`・`filter` を付けない（舞台が包含ブロックになり、部屋が舞台の中へずれる）。
 */
export function roomGridCss(): string {
  const stagePadding = `${String(HUB_STAGE_PADDING_PX)}px`
  return `  body { margin: 0; height: 100vh; overflow: hidden; display: grid; grid-template-columns: var(--list-width) minmax(0, 1fr); background: #1c1c1c; color: #eee; font-family: sans-serif; --list-width: ${LIST_DEFAULT_WIDTH_CSS}; }
  body[data-view="full"] { grid-template-columns: minmax(0, 1fr); }
  body[data-view="full"] .hub-sidebar { display: none; }
  .hub-stage { min-width: 0; min-height: 0; overflow-y: auto; padding: ${stagePadding}; }
  body:not([data-view="grid"]) .hub-stage { overflow: hidden; }
  .room-grid-empty { margin: 0; color: #a8a8a8; }
  .stop-hub-dialog { max-width: min(440px, calc(100vw - 48px)); padding: 16px 20px; border: 1px solid #666; border-radius: 10px; background: #2a2a2a; color: #eee; font-size: 14px; }
  .stop-hub-dialog::backdrop { background: rgb(0 0 0 / 55%); }
  .stop-hub-dialog h2 { margin: 0 0 8px; font-size: 16px; }
  .stop-hub-dialog p { margin: 0 0 16px; line-height: 1.6; }
  .stop-hub-actions { display: flex; gap: 8px; justify-content: flex-end; }
  .stop-hub-actions button { padding: 4px 14px; border: 1px solid #777; border-radius: 999px; background: none; color: inherit; font: inherit; cursor: pointer; }
  .stop-hub-actions button:hover { background: #444; }
  .stop-hub-actions .stop-hub-confirm { border-color: #b0574a; background: #8a3a30; color: #fff; }
  .stop-hub-actions .stop-hub-confirm:hover { background: #a3463a; }
  .room-number { flex: none; min-width: 20px; padding: 0 6px; border-radius: 999px; background: #555; text-align: center; font-variant-numeric: tabular-nums; }
  .room-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, max(520px, calc((100% - var(--room-gap)) / 2))), 1fr)); gap: var(--room-gap); --room-gap: ${stagePadding}; }
  .room { display: flex; flex-direction: column; border: 1px solid #555; min-width: 0; }
  .room h2 { display: flex; gap: 8px; align-items: center; margin: 0; padding: 6px 8px; font-size: 14px; background: #333; }
  .room-title { flex: 1; min-width: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
  .room-place { margin-left: 10px; color: #aaa; font-weight: normal; }
  .room-action { flex: none; padding: 2px 10px; border: 1px solid #777; border-radius: 999px; font-size: 12px; cursor: pointer; }
  .room-action:hover { background: #444; }
  button.room-action { background: none; color: inherit; font-family: inherit; font-weight: inherit; }
  .room-bring-to-front:disabled { cursor: progress; opacity: 0.6; }
  .room-bring-to-front-result { flex: none; color: #e0a63a; font-size: 12px; font-weight: normal; }
  .room-expand, .room-collapse { display: none; }
  .room-frame { container-type: inline-size; aspect-ratio: ${String(ROOM_FRAME_WIDTH_PX)} / ${String(ROOM_FRAME_HEIGHT_PX)}; overflow: hidden; }
  .room iframe { display: block; width: ${String(ROOM_FRAME_WIDTH_PX)}px; height: ${String(ROOM_FRAME_HEIGHT_PX)}px; border: 0; transform-origin: 0 0; scale: calc(100cqi / ${String(ROOM_FRAME_WIDTH_PX)}px); }
  body:not([data-view="grid"]) .room:not([data-selected]) { visibility: hidden; }
  body:not([data-view="grid"]) .room-open { display: none; }
  .room[data-selected] { position: fixed; z-index: 1; margin: 0; background: #1c1c1c; }
  .room[data-selected] .room-frame { flex: 1; aspect-ratio: auto; }
  .room[data-selected] iframe { width: 100%; height: 100%; scale: none; }
  body[data-view="list"] .room[data-selected] { inset: ${stagePadding} ${stagePadding} ${stagePadding} calc(var(--list-width) + ${stagePadding}); }
  body[data-view="list"] .room[data-selected] .room-expand { display: inline; }
  body[data-view="full"] .room[data-selected] { inset: 0; }
  body[data-view="full"] .room[data-selected] .room-collapse { display: inline; }
  body.is-resizing-list, body.is-resizing-list * { cursor: col-resize; user-select: none; }
  body.is-resizing-list iframe { pointer-events: none; }
  body.is-page-hidden .room iframe { visibility: hidden; }`
}
