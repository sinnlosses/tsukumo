// ハブのページの、部屋の追加と、部屋を止める・起こし直す確認と、作業ツリーの削除の `<dialog>` の HTML と CSS を組む。

import { basename, join } from "node:path"

import { homeShortenedPath } from "../../src/server/adapter/tsukumo-home.ts"
import { escapeHtml } from "../../src/shared/utils/escape-html.ts"
import type { WorktreeCreationChoice, WorktreeSeries } from "./worktree-create.ts"
import type { RepositoryWorktree } from "./worktree-list.ts"

/**
 * 追加のダイアログの選択肢。`worktrees` はページを組んだときの部屋の無い作業ツリー、`creations` は作業ツリーを作れるリポジトリの既定で、
 * `home` は字のパスを `~` にするのに使う。
 */
export type HubAddRoom = {
  readonly worktrees: readonly RepositoryWorktree[]
  readonly creations: readonly WorktreeCreationChoice[]
  readonly home: string
}

type AddRoomPlace = "new" | "worktree" | "directory"

/** 場所ごとの押すボタンの語。ページのスクリプトも場所を切り替えるたびにこの語へ差し替える。 */
export const ADD_ROOM_SUBMIT_LABELS = {
  new: "作業ツリーを作って部屋を起こす",
  worktree: "部屋を起こす",
  directory: "部屋を起こす",
} as const satisfies Record<AddRoomPlace, string>

const ROOM_RECORD_NOTE =
  "会話の記録は残る。同じ作業ツリーで起こし直した部屋の「セッション」の一覧から続きを開ける。作業ツリーは消さない。"

/**
 * 部屋の追加。場所は「新しい作業ツリー」「部屋の無い作業ツリー（n）」「ほかのディレクトリ」の切り替えで、
 * 部屋の無い作業ツリーがあればそれ、無くて作業ツリーを作れるリポジトリがあれば「新しい作業ツリー」、どちらも無ければ「ほかのディレクトリ」を選んだ形で開く。
 * 作業ツリーの選択肢の値は実際のパスで、字は名前と、ホームを `~` にしたパスとブランチ。理由の置き場は断られたときにだけ出す。
 */
export function addRoomDialogHtml({ worktrees, creations, home }: HubAddRoom): string {
  const hasWorktrees = worktrees.length > 0
  const place: AddRoomPlace = hasWorktrees ? "worktree" : creations.length > 0 ? "new" : "directory"
  const choices = worktrees
    .map(
      (worktree, index) =>
        `<label class="add-room-choice"><input type="radio" name="worktree" value="${escapeHtml(worktree.path)}"${index === 0 ? " checked" : ""}><span class="add-room-choice-name">${escapeHtml(basename(worktree.path))}</span><span class="add-room-choice-detail">${escapeHtml(addRoomWorktreeDetail(worktree, home))}</span></label>`,
    )
    .join("")
  return `<dialog class="room-dialog add-room-dialog" aria-labelledby="add-room-title">
<form class="add-room-form">
<h2 id="add-room-title">部屋を追加</h2>
<p class="room-dialog-lead">部屋を起こす場所を選ぶ。</p>
<div class="room-dialog-body">
<div class="add-room-places" role="radiogroup" aria-label="場所">${placeHtml("new", "新しい作業ツリー", place)}${placeHtml("worktree", `部屋の無い作業ツリー（${String(worktrees.length)}）`, place)}${placeHtml("directory", "ほかのディレクトリ", place)}</div>
<div class="add-room-panel add-room-new" data-place="new"${hiddenUnless(place === "new")}>${newWorktreeHtml(creations, home)}</div>
<div class="add-room-panel" data-place="worktree"${hiddenUnless(place === "worktree")}>${hasWorktrees ? choices : `<p class="add-room-empty">並べているリポジトリに、部屋の無い作業ツリーは無い</p>`}</div>
<label class="add-room-panel add-room-field" data-place="directory"${hiddenUnless(place === "directory")}><span>パス（絶対パスか ~/ で始まるパス）</span><input type="text" name="directory" autocomplete="off" spellcheck="false"></label>
<p class="add-room-reason" role="alert" hidden></p>
</div>
<div class="room-dialog-actions"><span class="room-dialog-note">Esc で閉じる</span><button type="button" class="add-room-cancel">キャンセル</button><button type="submit" class="add-room-submit">${ADD_ROOM_SUBMIT_LABELS[place]}</button></div>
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

/**
 * 作業ツリーを消す前の検査と、消したあとの知らせ。題・導入文・検査の表の行・赤い帯・知らせ・押すボタンの語はページのスクリプトが入れる。
 * 表の行は `data-mark`（`CheckMark`）を持ち、図柄は CSS が描く。押すボタンは左、キャンセルは右で初めのフォーカスを持つ。
 */
export function worktreeRemoveDialogHtml(): string {
  return `<dialog class="room-dialog worktree-remove-dialog" aria-labelledby="worktree-remove-title">
<h2 id="worktree-remove-title"></h2>
<p class="room-dialog-lead"></p>
<div class="room-dialog-body">
<ul class="worktree-checks"></ul>
<p class="worktree-remove-alert" role="alert" hidden></p>
<p class="worktree-remove-notice" role="status" hidden></p>
</div>
<div class="room-dialog-actions"><button type="button" class="worktree-remove-submit"></button><button type="button" class="worktree-remove-cancel" autofocus>キャンセル</button></div>
</dialog>`
}

/** 3つのダイアログの CSS。地と枠は「全部止めて終わる」の確認（`.stop-hub-dialog`）にそろえ、検査の表の語と値は地の字にする。 */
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
  .room-dialog-actions .room-confirm-ok, .room-dialog-actions .worktree-remove-submit { border-color: #b0574a; color: #f2b0a0; }
  .room-dialog-actions button[hidden] { display: none; }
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
  .add-room-new { gap: 10px; }
  .add-room-row { display: grid; grid-template-columns: 112px minmax(0, 1fr); gap: 10px; align-items: center; font-size: 13px; }
  .add-room-label { color: #a8a8a8; }
  .add-room-control { display: flex; gap: 8px; align-items: center; min-width: 0; padding: 0 10px; border: 1px solid #555; border-radius: 6px; background: #1c1c1c; }
  .add-room-control:focus-within { border-color: #f2b0a0; }
  .add-room-control input, .add-room-control select { flex: 1 1 auto; min-width: 0; padding: 6px 0; border: 0; background: none; color: #eee; font: inherit; outline: none; }
  .add-room-control select { appearance: none; cursor: pointer; }
  .add-room-control:has(select)::after { content: "⌄"; flex: none; translate: 0 -3px; color: #a8a8a8; pointer-events: none; }
  .add-room-control option { background: #2a2a2a; }
  .add-room-hint { flex: 0 1 auto; min-width: 0; overflow: hidden; color: #8a8a8a; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
  .add-room-hint[hidden] { display: none; }
  .add-room-where { margin: 0; padding: 8px 10px; border-radius: 6px; background: #1c1c1c; color: #a8a8a8; font-size: 12px; overflow-wrap: anywhere; }
  .add-room-where code { color: #eee; }
  .add-room-install { display: flex; gap: 8px; align-items: center; font-size: 13px; cursor: pointer; }
  .add-room-install[hidden] { display: none; }
  .add-room-install input { margin: 0; accent-color: #f2b0a0; }
  .add-room-reason { margin: 0; color: #e5787a; font-size: 12px; overflow-wrap: anywhere; }
  .room-confirm-alert, .worktree-remove-alert { margin: 0; padding: 8px 12px; border-left: 3px solid #e5787a; background: #3a2e2e; font-weight: 600; }
  .room-confirm-record { margin: 0; color: #ccc; font-size: 13px; line-height: 1.6; }
  .worktree-checks { margin: 0; padding: 0; border: 1px solid #3c3c3c; border-radius: 8px; list-style: none; }
  .worktree-checks[hidden] { display: none; }
  .worktree-checks li { display: grid; grid-template-columns: 18px 160px minmax(0, 1fr); gap: 8px; padding: 8px 12px; font-size: 13px; overflow-wrap: anywhere; }
  .worktree-checks li + li { border-top: 1px solid #3c3c3c; }
  .worktree-checks li::before { content: ""; font-weight: 700; }
  .worktree-checks li[data-mark="ok"]::before { content: "✓"; color: #7fbf8a; }
  .worktree-checks li[data-mark="warn"]::before { content: "!"; color: #e0a63a; }
  .worktree-checks li[data-mark="ng"]::before { content: "✕"; color: #e5787a; }
  .worktree-checks li[data-mark="none"]::before { content: "–"; color: #7fbf8a; }
  .worktree-remove-notice { margin: 0; font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; }`
}

/** 追加のダイアログの、部屋の無い作業ツリーの選択肢に添える字（ホームを `~` にしたパスとブランチ）。 */
export function addRoomWorktreeDetail(worktree: RepositoryWorktree, home: string): string {
  return [
    homeShortenedPath(worktree.path, home),
    ...(worktree.branch === undefined ? [] : [`ブランチ ${worktree.branch}`]),
  ].join("・")
}

/** 既定の名前を決めた並びの添え字。並びが無ければ空。 */
export function seriesHint(series?: WorktreeSeries): string {
  if (series === undefined) {
    return ""
  }
  const range =
    series.min === series.max ? String(series.min) : `${String(series.min)}〜${String(series.max)}`
  return `今ある ${series.base}-${range} の次`
}

function placeHtml(value: AddRoomPlace, label: string, checked: AddRoomPlace): string {
  return `<label class="add-room-place"><input type="radio" name="place" value="${value}"${value === checked ? " checked" : ""}><span>${escapeHtml(label)}</span></label>`
}

/**
 * 「新しい作業ツリー」の欄。最初のリポジトリの既定を入れた形で組む。
 * リポジトリの選択肢は、ページのスクリプトが選び直したときに欄を入れ直す既定（名前・名前の添え字・`~` にした置き場の親・元にできるブランチ・依存の印）を data 属性に持つ。
 */
function newWorktreeHtml(creations: readonly WorktreeCreationChoice[], home: string): string {
  const [first] = creations
  if (first === undefined) {
    return `<p class="add-room-empty">並べているリポジトリに、作業ツリーを作れるリポジトリは無い</p>`
  }
  const repositories = creations
    .map(
      (creation, index) =>
        `<option value="${escapeHtml(creation.repository.path)}"${index === 0 ? " selected" : ""} data-name="${escapeHtml(creation.name)}" data-hint="${escapeHtml(seriesHint(creation.series))}" data-parent="${escapeHtml(homeShortenedPath(creation.parent, home))}" data-branches="${escapeHtml(JSON.stringify(creation.branches))}" data-lockfile="${String(creation.hasLockfile)}">${escapeHtml(creation.repository.name)}</option>`,
    )
    .join("")
  const bases = first.branches
    .map(
      (branch, index) =>
        `<option value="${escapeHtml(branch)}"${index === 0 ? " selected" : ""}>${escapeHtml(branch)}</option>`,
    )
    .join("")
  const hint = seriesHint(first.series)
  return `<label class="add-room-row"><span class="add-room-label">リポジトリ</span><span class="add-room-control"><select name="repository">${repositories}</select><span class="add-room-hint" data-hint="repository">${escapeHtml(first.repository.path)}</span></span></label>
<label class="add-room-row"><span class="add-room-label">名前</span><span class="add-room-control"><input type="text" name="name" value="${escapeHtml(first.name)}" autocomplete="off" spellcheck="false"><span class="add-room-hint" data-hint="name"${hiddenUnless(hint !== "")}>${escapeHtml(hint)}</span></span></label>
<label class="add-room-row"><span class="add-room-label">元にするブランチ</span><span class="add-room-control"><select name="base">${bases}</select></span></label>
<label class="add-room-row"><span class="add-room-label">ブランチ名</span><span class="add-room-control"><input type="text" name="branch" value="${escapeHtml(first.name)}" autocomplete="off" spellcheck="false"></span></label>
<p class="add-room-where">作る場所 <code class="add-room-where-path">${escapeHtml(homeShortenedPath(join(first.parent, first.name), home))}</code></p>
<label class="add-room-install"${hiddenUnless(first.hasLockfile)}><input type="checkbox" name="install" checked>依存を入れる（<code>pnpm install</code>）</label>`
}

function hiddenUnless(shown: boolean): string {
  return shown ? "" : " hidden"
}
