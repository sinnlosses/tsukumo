// 格子のページの CSS。

import { LIST_DEFAULT_WIDTH_CSS } from "./list-width-script.ts"

/**
 * 各マスの iframe を描く仮の大きさ（16:9）。ビューは幅 760px 以下で狭い画面の並びに切り替わる
 * （docs/requirements.md「画面レイアウト」）ので、マスの実寸で描かせずにこの大きさで広い画面として描かせ、
 * マスの幅まで縮めて見せる。
 */
const ROOM_FRAME_WIDTH_PX = 1600
const ROOM_FRAME_HEIGHT_PX = 900

/** `<style>` の中身。 */
export function roomGridCss(): string {
  return `  body { margin: 0; padding: 56px 12px 12px; background: #1c1c1c; color: #eee; font-family: sans-serif; }
  .grid-controller { position: fixed; top: 8px; left: 50%; translate: -50% 0; z-index: 2; display: flex; gap: 6px; align-items: center; width: max-content; max-width: calc(100vw - 32px); padding: 4px 6px 4px 8px; border: 1px solid #666; border-radius: 999px; background: rgb(40 40 40 / 92%); box-shadow: 0 4px 16px rgb(0 0 0 / 45%); font-size: 12px; overflow-x: auto; }
  .grid-pad { flex: none; min-width: 24px; padding: 3px 8px; border: 1px solid #666; border-radius: 999px; text-align: center; cursor: pointer; font-variant-numeric: tabular-nums; }
  .grid-pad:hover { background: #444; }
  .grid-pad { background: none; color: inherit; font: inherit; }
  .grid-pad:not(.is-key-ready) { border-style: dashed; }
  .grid-pad[aria-pressed="true"] { background: #e8e8e8; border-color: #e8e8e8; color: #1c1c1c; }
  .grid-switch { flex: none; display: flex; padding: 2px; border: 1px solid #666; border-radius: 999px; }
  .grid-switch button { padding: 2px 10px; border: 0; border-radius: 999px; background: none; color: inherit; font: inherit; cursor: pointer; }
  .grid-switch button[aria-pressed="true"] { background: #e8e8e8; color: #1c1c1c; }
  .grid-pad[data-mark]::after { content: attr(data-mark); margin-left: 4px; }
  .grid-pad[data-status="awaiting-answer"] { border-color: #e0a63a; }
  .grid-pad[data-status="awaiting-answer"]::after { color: #e0a63a; }
  .grid-grip { flex: none; padding: 2px 2px 2px 0; color: #999; font-size: 14px; cursor: grab; touch-action: none; user-select: none; }
  .grid-controller.is-dragging, .grid-controller.is-dragging .grid-grip { cursor: grabbing; }
  .grid-hint { flex: none; color: #aaa; white-space: nowrap; }
  .grid-hint kbd { font-family: inherit; }
  .grid-end { position: sticky; right: 0; flex: none; display: flex; gap: 6px; align-items: center; background: rgb(40 40 40); }
  .room-grid-reload { flex: none; padding: 3px 12px; border: 1px solid #777; border-radius: 999px; background: rgb(40 40 40); color: inherit; text-decoration: none; }
  .room-grid-reload:hover { background: #444; }
  body[data-view="full"] .room-grid-reload { display: none; }
  .stop-hub { flex: none; padding: 3px 12px; border: 1px solid #b0574a; border-radius: 999px; background: none; color: #f2b0a0; font: inherit; cursor: pointer; }
  .stop-hub:hover:not(:disabled) { background: #4a2a25; }
  .stop-hub:disabled { opacity: 0.5; cursor: default; }
  .stop-hub-result { flex: none; color: #f2b0a0; white-space: nowrap; }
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
  .room-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, max(520px, calc((100% - var(--room-gap)) / 2))), 1fr)); gap: var(--room-gap); --room-gap: 12px; }
  .room { display: flex; flex-direction: column; border: 1px solid #555; min-width: 0; }
  .room h2 { display: flex; gap: 8px; align-items: center; margin: 0; padding: 6px 8px; font-size: 14px; background: #333; }
  .room-status { flex: none; padding: 0 8px; border: 1px solid #888; border-radius: 999px; font-size: 12px; font-weight: normal; }
  .room-status[data-status="awaiting-answer"] { border-color: #e0a63a; background: #e0a63a; color: #1c1c1c; font-weight: bold; }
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
  body { --list-width: ${LIST_DEFAULT_WIDTH_CSS}; }
  body:not([data-view="grid"]) { overflow: hidden; }
  body:not([data-view="grid"]) .room:not([data-selected]) { visibility: hidden; }
  body:not([data-view="grid"]) .room-open { display: none; }
  .room[data-selected] { position: fixed; z-index: 1; margin: 0; background: #1c1c1c; }
  .room[data-selected] .room-frame { flex: 1; aspect-ratio: auto; }
  .room[data-selected] iframe { width: 100%; height: 100%; scale: none; }
  body[data-view="list"] .room[data-selected] { inset: 56px 12px 12px calc(24px + var(--list-width)); }
  body[data-view="list"].is-controller-moved .room[data-selected] { top: 12px; }
  body[data-view="list"] .room[data-selected] .room-expand { display: inline; }
  body[data-view="full"] .room[data-selected] { inset: 0; padding-top: 48px; }
  body[data-view="full"].is-controller-moved .room[data-selected] { padding-top: 0; }
  body[data-view="full"] .room[data-selected] .room-collapse { display: inline; }
  .room-list { display: none; position: fixed; z-index: 1; top: 56px; left: 12px; bottom: 12px; width: var(--list-width); margin: 0; padding: 0; list-style: none; overflow-y: auto; flex-direction: column; gap: 6px; container-type: inline-size; }
  body[data-view="list"] .room-list { display: flex; }
  body[data-view="list"].is-controller-moved .room-list { top: 12px; }
  .list-resizer { display: none; position: fixed; z-index: 1; top: 56px; bottom: 12px; left: calc(12px + var(--list-width)); width: 12px; cursor: col-resize; touch-action: none; outline: none; }
  body[data-view="list"] .list-resizer { display: block; }
  body[data-view="list"].is-controller-moved .list-resizer { top: 12px; }
  .list-resizer::before { content: ""; position: absolute; top: 0; bottom: 0; left: 5px; width: 2px; border-radius: 1px; background: transparent; transition: background 0.1s 0.3s; }
  .list-resizer:hover::before { background: #f2b0a0; }
  .list-resizer:focus-visible::before, body.is-resizing-list .list-resizer::before { background: #f2b0a0; transition: none; }
  .list-resizer::after { content: attr(data-width); position: absolute; top: 50%; left: 14px; translate: 0 -50%; padding: 2px 8px; border-radius: 999px; background: #f2b0a0; color: #1c1c1c; font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; opacity: 0; pointer-events: none; }
  body.is-resizing-list .list-resizer::after { opacity: 1; }
  body.is-resizing-list, body.is-resizing-list * { cursor: col-resize; user-select: none; }
  body.is-resizing-list iframe { pointer-events: none; }
  .room-row { display: flex; gap: 8px; width: 100%; padding: 8px; border: 1px solid #555; border-radius: 8px; background: #262626; color: inherit; font: inherit; font-size: 14px; line-height: 1.45; text-align: left; cursor: pointer; }
  .room-row[aria-pressed="true"] { border-color: #f2b0a0; background: #333; }
  .room-row .room-number { min-width: 18px; padding: 0 5px; font-size: 12px; }
  .room-row .room-place { margin-left: 8px; font-size: 12px; }
  .row-face { flex: none; width: 36px; height: 36px; border-radius: 50%; object-fit: cover; }
  .row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  .row-head { display: flex; gap: 8px; align-items: center; }
  .row-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row-progress { display: flex; flex-direction: column; gap: 4px; }
  .row-speech { display: flex; flex-direction: column; gap: 2px; }
  .row-progress[hidden], .row-speech[hidden] { display: none; }
  .row-track { display: flex; gap: 3px; height: 4px; }
  .row-track i { flex: 1; border-radius: 2px; background: #555; }
  .row-track i[data-segment="done"] { background: #f2b0a0; }
  .row-track i[data-segment="current"] { background: linear-gradient(90deg, #f2b0a0 45%, #555 45%); }
  .row-track i[data-segment="asking"] { background: #e0a63a; }
  .row-line { display: flex; gap: 8px; align-items: baseline; font-size: 12px; }
  .row-phase { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row-time { flex: none; color: #aaa; }
  .row-speech { padding-left: 8px; border-left: 2px solid #f2b0a0; font-size: 12px; }
  .row-speaker { color: #f2b0a0; }
  .room-row[aria-pressed="true"] .row-speech { display: none; }
  @container (max-width: 300px) {
    .row-line { flex-wrap: wrap; row-gap: 0; }
    .row-phase { flex-basis: calc(100% - 3em); }
    .row-time { flex-basis: 100%; }
  }
  body.is-controller-moved { padding-top: 12px; }
  body.is-page-hidden .room iframe { visibility: hidden; }
  @media (max-width: 600px) {
    .grid-hint { display: none; }
  }`
}
