// ハブのページの左のサイドバー（頭・群の見出し・行・下端・幅のつまみ）の CSS。

/**
 * `<style>` に足す中身。サイドバーは文書の流れに置き、本体 `.sidebar-body` だけが縦にスクロールする。
 * 状態の語は `::before` の図柄（`data-mark`）を状態の色で描き、語は地の字にする。
 * 行の `@container` は `.sidebar-body` の幅で効く。
 * 行の「⋯」は Tab で届くよう `opacity` で隠す。メニューは UA の `[popover]` の `inset`・`margin` を外し、
 * 行ごとの `anchor-scope` で自分の行の「⋯」に `position-area` で付ける（アンカー配置の無いブラウザでは窓の中央に出る）。
 */
export function hubSidebarCss(): string {
  return `  .hub-sidebar { position: relative; z-index: 2; display: flex; flex-direction: column; min-width: 0; min-height: 0; container: sidebar / inline-size; border-right: 1px solid #3c3c3c; background: #222; }
  .sidebar-head { display: flex; flex-wrap: nowrap; gap: 6px; align-items: center; padding: 8px 8px 8px 10px; border-bottom: 1px solid #3c3c3c; font-size: 10px; }
  .sidebar-mark { flex: none; display: inline-grid; place-items: center; width: 18px; height: 18px; margin-right: auto; border-radius: 5px; background: #f2b0a0; color: #1c1c1c; font-size: 11px; }
  .jump-awaiting { flex: none; display: inline-flex; gap: 3px; align-items: center; height: 20px; padding: 0 7px; border: 1px solid #e0a63a; border-radius: 999px; background: none; color: inherit; font: inherit; white-space: nowrap; cursor: pointer; }
  .jump-awaiting[hidden] { display: none; }
  .jump-mark { color: #e0a63a; font-weight: 700; }
  .jump-awaiting:hover { background: #333; }
  @container sidebar (max-width: 270px) { .jump-label { display: none; } }
  .grid-switch { flex: none; display: inline-flex; padding: 1px; border: 1px solid #555; border-radius: 999px; }
  .grid-switch button { padding: 1px 7px; border: 0; border-radius: 999px; background: none; color: inherit; font: inherit; cursor: pointer; }
  .grid-switch button[aria-pressed="true"] { background: #e8e8e8; color: #1c1c1c; }
  .add-room, .room-grid-reload { flex: none; display: inline-grid; place-items: center; width: 22px; height: 22px; padding: 0; border: 1px solid #555; border-radius: 6px; background: none; color: inherit; font: inherit; font-size: 12px; line-height: 1; text-decoration: none; cursor: pointer; }
  .add-room { border-color: #b0574a; background: #4a2c28; color: #f2b0a0; }
  .add-room:hover { background: #5c3530; }
  .room-grid-reload:hover { background: #333; }
  .sidebar-body { flex: 1; min-height: 0; overflow-y: auto; padding: 8px 10px 12px; container-type: inline-size; }
  .room-group + .room-group { margin-top: 14px; }
  .room-group-head { display: flex; gap: 6px; align-items: baseline; margin: 2px 4px 4px; color: #a8a8a8; font-size: 10px; font-weight: 600; letter-spacing: 0.02em; }
  .room-group-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .room-group-count { flex: none; color: #7a7a7a; font-size: 9px; font-weight: normal; }
  .worktree-create { flex: none; align-self: center; margin-left: auto; display: inline-grid; place-items: center; width: 18px; height: 18px; padding: 0; border: 1px solid transparent; border-radius: 5px; background: none; color: #a8a8a8; font: inherit; font-size: 12px; line-height: 1; cursor: pointer; }
  .worktree-create:hover, .worktree-create:focus-visible { border-color: #555; background: #2e2e2e; color: #eee; }
  .sidebar-rows { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
  .sidebar-foot { display: flex; gap: 8px; align-items: center; padding: 6px 10px; border-top: 1px solid #3c3c3c; color: #a8a8a8; font-size: 10px; }
  .sidebar-count { flex: none; }
  .stop-hub-result { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #f2b0a0; }
  .stop-hub { flex: none; margin-left: auto; padding: 2px 8px; border: 1px solid transparent; border-radius: 999px; background: none; color: inherit; font: inherit; cursor: pointer; }
  .stop-hub:hover:not(:disabled) { border-color: #b0574a; color: #f2b0a0; }
  .stop-hub:disabled { opacity: 0.5; cursor: default; }
  .list-resizer { position: absolute; top: 0; bottom: 0; right: -6px; width: 12px; cursor: col-resize; touch-action: none; outline: none; }
  .list-resizer::before { content: ""; position: absolute; top: 0; bottom: 0; left: 5px; width: 2px; border-radius: 1px; background: transparent; transition: background 0.1s 0.3s; }
  .list-resizer:hover::before { background: #f2b0a0; }
  .list-resizer:focus-visible::before, body.is-resizing-list .list-resizer::before { background: #f2b0a0; transition: none; }
  .list-resizer::after { content: attr(data-width); position: absolute; top: 50%; left: 14px; translate: 0 -50%; padding: 2px 8px; border-radius: 999px; background: #f2b0a0; color: #1c1c1c; font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; opacity: 0; pointer-events: none; }
  body.is-resizing-list .list-resizer::after { opacity: 1; }
  .sidebar-row { position: relative; anchor-scope: --row-more; }
  .row-more { position: absolute; top: 7px; right: 6px; anchor-name: --row-more; display: inline-grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 1px solid transparent; border-radius: 6px; background: none; color: #a8a8a8; font: inherit; font-size: 15px; line-height: 1; cursor: pointer; opacity: 0; }
  .sidebar-row:hover .row-more, .sidebar-row:focus-within .row-more, .room-row[aria-pressed="true"] ~ .row-more, .sidebar-row:has(.room-menu:popover-open) .row-more { opacity: 1; }
  .row-more:hover, .row-more:focus-visible, .sidebar-row:has(.room-menu:popover-open) .row-more { border-color: #555; background: #2e2e2e; color: #eee; }
  .row-result { display: block; margin: 2px 8px 0; color: #e0a63a; font-size: 12px; }
  .row-result[hidden] { display: none; }
  .room-menu { position-anchor: --row-more; position-area: block-end span-inline-end; position-try-fallbacks: flip-block; inset: auto; margin: 4px 0 0; min-width: 220px; padding: 4px; border: 1px solid #555; border-radius: 8px; background: #2a2a2a; color: #eee; box-shadow: 0 10px 30px rgb(0 0 0 / 55%); font-size: 13px; }
  .room-menu-group + .room-menu-group { margin-top: 4px; padding-top: 4px; border-top: 1px solid #3c3c3c; }
  .room-menu-heading { margin: 6px 8px 2px; color: #7a7a7a; font-size: 12px; }
  .room-menu [role="menuitem"] { display: flex; gap: 16px; justify-content: space-between; width: 100%; padding: 5px 8px; border: 0; border-radius: 5px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
  .room-menu [role="menuitem"]:hover, .room-menu [role="menuitem"]:focus-visible { background: #3a3a3a; outline: none; }
  .room-menu [role="menuitem"]:disabled { cursor: progress; opacity: 0.6; }
  .room-menu kbd { color: #7a7a7a; font-family: inherit; font-size: 12px; }
  .room-row { display: flex; gap: 8px; width: 100%; padding: 8px; border: 1px solid transparent; border-radius: 8px; background: #262626; color: inherit; font: inherit; font-size: 14px; line-height: 1.45; text-align: left; cursor: pointer; }
  .room-row:hover { background: #2c2c2c; }
  .room-row[aria-pressed="true"] { border-color: #f2b0a0; background: #303030; }
  .room-row .room-number { min-width: 18px; padding: 0 5px; font-size: 12px; }
  .room-row:not(.is-key-ready) .room-number { outline: 1px dashed #999; outline-offset: -1px; }
  .room-row .room-place { margin-left: 8px; font-size: 12px; }
  .row-face { flex: none; width: 36px; height: 36px; border-radius: 50%; object-fit: cover; }
  .row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
  .row-head { display: flex; gap: 6px; align-items: center; min-height: 22px; padding-right: 26px; }
  .row-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row-status { flex: none; display: inline-flex; gap: 2px; align-items: center; font-size: 12px; white-space: nowrap; }
  .row-status[hidden] { display: none; }
  .row-status::before { content: attr(data-mark); display: inline-grid; place-items: center; width: 14px; height: 14px; font-size: 12px; font-weight: 700; }
  .row-status[data-status="working"]::before { color: #f2b0a0; }
  .row-status[data-status="awaiting-answer"]::before { color: #e0a63a; }
  .row-status[data-status="done"]::before { color: #7fbf8a; }
  .row-status[data-status="failed"]::before { color: #e5787a; }
  .row-status[data-status="stopped"]::before { color: #7a7a7a; }
  .row-status[data-status="starting"]::before { content: ""; width: 8px; height: 8px; margin: 1px 3px; border: 2px solid #f2b0a0; border-right-color: transparent; border-radius: 50%; animation: row-spin 1s linear infinite; }
  @keyframes row-spin { to { rotate: 1turn; } }
  @media (prefers-reduced-motion: reduce) { .row-status[data-status="starting"]::before { animation: none; } }
  .row-external { flex: none; padding: 0 6px; border: 1px dashed #555; border-radius: 4px; color: #a8a8a8; font-size: 11px; }
  .slot-row { display: flex; gap: 8px; padding: 8px; border: 1px dashed #3c3c3c; border-radius: 8px; font-size: 14px; line-height: 1.45; }
  .roomless-row { align-items: center; gap: 6px; height: 24px; padding: 0 6px 0 8px; border: 0; border-radius: 6px; color: #a8a8a8; font-size: 10px; line-height: 1; }
  .free-mark { flex: none; width: 7px; height: 7px; border: 1px dashed #7a7a7a; border-radius: 50%; }
  .roomless-row .row-name { flex: 0 0 auto; max-width: 45%; color: #eee; }
  .roomless-row .room-place { flex: 0 10 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-left: 0; color: #7a7a7a; font-size: 9px; }
  .roomless-row .worktree-state { flex: 0 1000 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 9px; }
  .sidebar-row[data-kind="roomless"] .row-more { top: 0; width: 24px; height: 24px; font-size: 13px; }
  .sidebar-row[data-kind="roomless"]:has(> .row-more) .roomless-row { padding-right: 36px; }
  .lane-row { display: flex; gap: 4px; align-items: baseline; padding: 1px 6px 3px 40px; color: #7a7a7a; font-size: 9px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .lane-note { color: #7a7a7a; overflow: hidden; text-overflow: ellipsis; }
  .worktree-state { color: #a8a8a8; font-size: 12px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  .worktree-state[hidden] { display: none; }
  .worktree-start { flex: none; margin-left: auto; height: 18px; padding: 0 8px; border: 1px solid #555; border-radius: 999px; background: none; color: inherit; font: inherit; font-size: 10px; white-space: nowrap; cursor: pointer; }
  .worktree-start:hover:not(:disabled) { background: #3a3a3a; }
  .worktree-start:disabled { cursor: progress; opacity: 0.6; }
  .row-note { color: #a8a8a8; font-size: 12px; overflow-wrap: anywhere; }
  .row-log { align-self: flex-start; padding: 1px 10px; border: 1px solid #555; border-radius: 999px; background: none; color: inherit; font: inherit; font-size: 12px; cursor: pointer; }
  .row-log:hover { background: #333; }
  .row-log:disabled { cursor: progress; opacity: 0.6; }
  .room-menu .room-stop { color: #f2a0a0; }
  .row-progress { display: flex; flex-direction: column; gap: 4px; }
  .row-speech { display: flex; flex-direction: column; gap: 2px; padding-left: 8px; border-left: 2px solid #f2b0a0; font-size: 12px; }
  .row-progress[hidden], .row-speech[hidden] { display: none; }
  .row-track { display: flex; gap: 3px; height: 4px; }
  .row-track i { flex: 1; border-radius: 2px; background: #4a4a4a; }
  .row-track i[data-segment="done"] { background: #f2b0a0; }
  .row-track i[data-segment="current"] { background: linear-gradient(90deg, #f2b0a0 45%, #4a4a4a 45%); }
  .row-track i[data-segment="asking"] { background: #e0a63a; }
  .row-line { display: flex; gap: 8px; align-items: baseline; font-size: 12px; }
  .row-phase { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row-time { flex: none; color: #a8a8a8; }
  .row-speaker { color: #f2b0a0; }
  body[data-view="grid"] .row-speech, .room-row[aria-pressed="true"] .row-speech { display: none; }
  @container (max-width: 300px) {
    .row-line { flex-wrap: wrap; row-gap: 0; }
    .row-phase { flex-basis: calc(100% - 3em); }
    .row-time { flex-basis: 100%; }
  }`
}
