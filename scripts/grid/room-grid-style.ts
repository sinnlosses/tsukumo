// 格子のページの CSS。

import type { Room } from "./room-grid.ts"

/**
 * 各マスの iframe を描く仮の大きさ（16:9）。ビューは幅 760px 以下で狭い画面の並びに切り替わる
 * （docs/requirements.md「画面レイアウト」）ので、マスの実寸で描かせずにこの大きさで広い画面として描かせ、
 * マスの幅まで縮めて見せる。
 */
const ROOM_FRAME_WIDTH_PX = 1600
const ROOM_FRAME_HEIGHT_PX = 900

/** 「格子に戻る」が選ぶ、どのマスも広げない側のラジオボタン。 */
export const ROOM_FOCUS_NONE_ID = "room-focus-none"

export function roomFocusId(room: Room): string {
  return `room-focus-${String(room.port)}`
}

/** `<style>` の中身。 */
export function roomGridCss(rooms: readonly Room[]): string {
  return `  body { margin: 0; padding: 56px 12px 12px; background: #1c1c1c; color: #eee; font-family: sans-serif; }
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
  body:has(.room > .room-focus:checked) .room:not(:has(> .room-focus:checked)) iframe { visibility: hidden; }
  body.is-page-hidden .room iframe { visibility: hidden; }
  @media (max-width: 600px) {
    .grid-hint { display: none; }
  }`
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
