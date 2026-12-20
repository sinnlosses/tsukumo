// ハブのページの、部屋の追加と、部屋を止める・起こし直す確認の `<dialog>` の HTML と CSS を組む。

import { basename } from "node:path"

import { homeShortenedPath } from "../../src/server/adapter/tsukumo-home.ts"
import { escapeHtml } from "../../src/shared/utils/escape-html.ts"
import type { RepositoryWorktree } from "./worktree-list.ts"

/** 追加のダイアログの選択肢。`worktrees` はページを組んだときの部屋の無い作業ツリーで、`home` は字のパスを `~` にするのに使う。 */
export type HubAddRoom = {
  readonly worktrees: readonly RepositoryWorktree[]
  readonly home: string
}

const ROOM_RECORD_NOTE =
  "会話の記録は残る。同じ作業ツリーで起こし直した部屋の「セッション」の一覧から続きを開ける。作業ツリーは消さない。"

/**
 * 部屋の追加。場所は「部屋の無い作業ツリー（n）」と「ほかのディレクトリ」の切り替えで、0件なら「ほかのディレクトリ」を選んだ形で開く。
 * 作業ツリーの選択肢の値は実際のパスで、字は名前と、ホームを `~` にしたパスとブランチ。理由の置き場は断られたときにだけ出す。
 */
export function addRoomDialogHtml({ worktrees, home }: HubAddRoom): string {
  const hasWorktrees = worktrees.length > 0
  const choices = worktrees
    .map((worktree, index) => {
      const detail = [
        homeShortenedPath(worktree.path, home),
        ...(worktree.branch === undefined ? [] : [`ブランチ ${worktree.branch}`]),
      ].join("・")
      return `<label class="add-room-choice"><input type="radio" name="worktree" value="${escapeHtml(worktree.path)}"${index === 0 ? " checked" : ""}><span class="add-room-choice-name">${escapeHtml(basename(worktree.path))}</span><span class="add-room-choice-detail">${escapeHtml(detail)}</span></label>`
    })
    .join("")
  return `<dialog class="room-dialog add-room-dialog" aria-labelledby="add-room-title">
<form class="add-room-form">
<h2 id="add-room-title">部屋を追加</h2>
<p class="room-dialog-lead">部屋を起こす場所を選ぶ。</p>
<div class="room-dialog-body">
<div class="add-room-places" role="radiogroup" aria-label="場所">${placeHtml("worktree", `部屋の無い作業ツリー（${String(worktrees.length)}）`, hasWorktrees)}${placeHtml("directory", "ほかのディレクトリ", !hasWorktrees)}</div>
<div class="add-room-panel" data-place="worktree"${hasWorktrees ? "" : " hidden"}>${hasWorktrees ? choices : `<p class="add-room-empty">並べているリポジトリに、部屋の無い作業ツリーは無い</p>`}</div>
<label class="add-room-panel add-room-field" data-place="directory"${hasWorktrees ? " hidden" : ""}><span>パス（絶対パスか ~/ で始まるパス）</span><input type="text" name="directory" autocomplete="off" spellcheck="false"></label>
<p class="add-room-reason" role="alert" hidden></p>
</div>
<div class="room-dialog-actions"><span class="room-dialog-note">Esc で閉じる</span><button type="button" class="add-room-cancel">キャンセル</button><button type="submit" class="add-room-submit">部屋を起こす</button></div>
</form>
</dialog>`
}

/**
 * 作業中・答え待ちの部屋を止める・起こし直す前の確認。題・導入文・注意の帯・押すボタンの語はページのスクリプトが入れる。
 * 押すボタンは左、キャンセルは右で初めのフォーカスを持つ。
 */
export function roomConfirmDialogHtml(): string {
  return `<dialog class="room-dialog room-confirm-dialog" aria-labelledby="room-confirm-title">
<h2 id="room-confirm-title"></h2>
<p class="room-dialog-lead"></p>
<div class="room-dialog-body">
<p class="room-confirm-alert"></p>
<p class="room-confirm-record">${ROOM_RECORD_NOTE}</p>
</div>
<div class="room-dialog-actions"><button type="button" class="room-confirm-ok"></button><button type="button" class="room-confirm-cancel" autofocus>キャンセル</button></div>
</dialog>`
}

/** 2つのダイアログの CSS。地と枠は「全部止めて終わる」の確認（`.stop-hub-dialog`）にそろえる。 */
export function roomDialogCss(): string {
  return `  .room-dialog { width: min(560px, calc(100vw - 48px)); padding: 0; border: 1px solid #666; border-radius: 10px; background: #2a2a2a; color: #eee; font-size: 14px; }
  .room-dialog::backdrop { background: rgb(0 0 0 / 55%); }
  .room-dialog h2 { margin: 0; padding: 16px 20px 0; font-size: 16px; }
  .room-dialog-lead { margin: 4px 20px 0; color: #ccc; }
  .room-dialog-body { display: flex; flex-direction: column; gap: 10px; padding: 14px 20px 16px; }
  .room-dialog-actions { display: flex; gap: 8px; align-items: center; justify-content: flex-end; padding: 12px 20px; border-top: 1px solid #3c3c3c; }
  .room-dialog-note { margin-right: auto; color: #a8a8a8; font-size: 12px; }
  .room-dialog-actions button { padding: 4px 14px; border: 1px solid #777; border-radius: 999px; background: none; color: inherit; font: inherit; cursor: pointer; }
  .room-dialog-actions button:hover { background: #444; }
  .room-dialog-actions button:disabled { cursor: progress; opacity: 0.6; }
  .room-dialog-actions .add-room-submit { border-color: #f2b0a0; background: #f2b0a0; color: #1c1c1c; }
  .room-dialog-actions .add-room-submit:hover { background: #f6c4b8; }
  .room-dialog-actions .room-confirm-ok { border-color: #b0574a; color: #f2b0a0; }
  .add-room-places { display: inline-flex; align-self: flex-start; padding: 2px; border: 1px solid #555; border-radius: 999px; }
  .add-room-place { padding: 3px 12px; border-radius: 999px; font-size: 13px; cursor: pointer; }
  .add-room-place:has(input:checked) { background: #e8e8e8; color: #1c1c1c; }
  .add-room-place:has(input:focus-visible) { outline: 2px solid #f2b0a0; outline-offset: 1px; }
  .add-room-place input { position: absolute; opacity: 0; pointer-events: none; }
  .add-room-panel { display: flex; flex-direction: column; gap: 6px; }
  .add-room-panel[hidden] { display: none; }
  .add-room-choice { display: flex; gap: 10px; align-items: baseline; padding: 10px 12px; border: 1px solid #444; border-radius: 8px; cursor: pointer; }
  .add-room-choice:has(input:checked) { border-color: #f2b0a0; background: #303030; }
  .add-room-choice input { align-self: center; margin: 0; accent-color: #f2b0a0; }
  .add-room-choice-name { flex: none; font-weight: 600; }
  .add-room-choice-detail { min-width: 0; color: #a8a8a8; font-size: 12px; overflow-wrap: anywhere; }
  .add-room-field { color: #a8a8a8; font-size: 12px; }
  .add-room-field input { padding: 6px 10px; border: 1px solid #555; border-radius: 6px; background: #1c1c1c; color: #eee; font: inherit; font-size: 14px; }
  .add-room-empty { margin: 0; color: #a8a8a8; }
  .add-room-reason { margin: 0; color: #e5787a; font-size: 12px; overflow-wrap: anywhere; }
  .room-confirm-alert { margin: 0; padding: 8px 12px; border-left: 3px solid #e5787a; background: #3a2e2e; font-weight: 600; }
  .room-confirm-record { margin: 0; color: #ccc; font-size: 13px; line-height: 1.6; }`
}

function placeHtml(value: "worktree" | "directory", label: string, checked: boolean): string {
  return `<label class="add-room-place"><input type="radio" name="place" value="${value}"${checked ? " checked" : ""}><span>${escapeHtml(label)}</span></label>`
}
