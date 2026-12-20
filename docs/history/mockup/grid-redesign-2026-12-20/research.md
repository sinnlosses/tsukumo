# 複数のエージェントを束ねる道具の作法（2026-12-20 時点の調べ）

tsukumo-grid の作り直し（部屋と作業ツリーの追加・削除、名前の見直し）の材料。7件を公式文書・README・ソースコード・changelog で調べた。【未確認】は一次情報で確かめられなかった点。

## 道具ごとの要点

| 道具 | 束ねる単位の呼び名 | 追加 | 作業ツリー | 削除・後始末 | 一覧の状態 |
| --- | --- | --- | --- | --- | --- |
| Conductor | workspace | branch・PR・issue から起こす。1ブランチに1つ | 自動。ベースは設定（例 origin/main、作る前に fetch）。Setup script・Files to copy | Archive が基本（History から復元）。設定「Delete branch on archive」「Archive on merge」 | unread、PR のバッジ、実験機能で attention・error |
| Claude Squad | instance / session | `n` 名前だけ、`N` 名前＋プロンプト＋ブランチ。上限10 | 自動。`~/.claude-squad/worktrees/`、ベースは今の HEAD | Kill は確認のあと worktree を強制削除し、自分で作ったブランチを `-D`。未コミットの検査なし。Pause は未コミットをコミットして worktree だけ消す | Running / Ready（入力待ち）/ Loading / Paused |
| Crystal（2026-02 に非推奨） | project の下に session | 1プロンプトから複数 | session ごとに自動【命名・置き場は未確認】 | Archived の状態あり | Running / Waiting / Stopped / Completed / Error、入力待ちで通知 |
| Vibe Kanban | workspace の中に session | project・repo・target branch・agent・最初のプロンプト | 自動（`vk/…`）。setup / cleanup script | Archive（残して隠す）と Delete（会話と worktree を消す、ブランチとコミットは残す）を分ける | Running / Idle / Needs Attention / Pinned、未コミットの件数と ahead/behind |
| Claude Code（agent view・`--worktree`・Desktop） | background session（画面は agent view） | 入力欄で Enter ごとに1セッション | `claude -w <名前>` で `.claude/worktrees/`。ベースは既定でリモートの既定ブランチ。`.worktreeinclude` | 終了時に残った作業を調べて聞く。agent view の削除は未 push のコミットがあると拒む（`--discard-unpushed` で押し切る）。Desktop は Archive で、未コミットがあれば確認 | Working / Needs input / Idle / Completed / Failed / Stopped。手当てが要るものを上のグループに集め、タブ名に「2 awaiting input」 |
| cmux | workspace（縦タブ） | 利用者がエージェントを起こす | 製品としては扱わない | workspace を閉じるだけ | ブランチ・PR・ポート・最新の通知文、入力待ちで青いリング |
| Xum（coder、旧 Mux） | workspace | runtime を Local / Worktree / SSH から選ぶ | `~/.xum/src/<project>/<workspace>`、init hooks | Archive と Delete を分け、それぞれにフック。Delete は未コミットがあると失敗しうる | エージェントが状態をサイドバーに報告 |

根拠:

- https://www.conductor.build/docs/concepts/workspaces-and-branches ・ https://www.conductor.build/docs/reference/scripts ・ https://www.conductor.build/docs/reference/settings/reference
- https://github.com/smtg-ai/claude-squad
- https://github.com/stravu/crystal
- https://vibekanban.com/docs/workspaces/managing-workspaces.md ・ https://vibekanban.com/docs/workspaces/interface.md
- https://code.claude.com/docs/en/worktrees.md ・ https://code.claude.com/docs/en/agent-view.md ・ https://code.claude.com/docs/en/desktop.md
- https://github.com/manaflow-ai/cmux ・ https://cmux.com/docs/notifications.md
- https://xum.cdr.dev/runtime/worktree.md ・ https://xum.cdr.dev/hooks/lifecycle.md

## 共通する作法（2件以上で一致）

1. エージェント1つに作業ツリーとブランチを1つずつ自動で作り、利用者は名前とプロンプトだけ渡す（Conductor・Claude Squad・Crystal・Vibe Kanban・Claude Code・Xum）
2. ベースは既定のブランチを fetch したもの（Conductor・Claude Code）
3. gitignore された `.env` のコピーとセットアップのスクリプト（Conductor・Claude Code・Vibe Kanban・Xum）
4. 止める・残して隠す（archive）・消す（delete）を分ける（Vibe Kanban・Xum・Claude Code Desktop。Conductor・Crystal は archive が中心）
5. 消すときの後始末のフック（Conductor・Vibe Kanban・Xum・Claude Code）
6. 入力待ちを実行中と別の状態にし、上に集めて知らせる（Claude Code・Vibe Kanban・Claude Squad・Crystal・cmux・Conductor）
7. PR の状態を一覧のバッジに出す（Conductor・Vibe Kanban・Claude Code・cmux）

## 分かれている点

1. 削除でブランチも消すか: 消す（Claude Squad・Claude Code）／消さない（Vibe Kanban）／設定（Conductor）
2. 未コミット・未 push の守り方: 拒む（Claude Code の未 push・Xum の未コミット）／確かめる（Claude Code の終了時・Desktop）／確かめない（Claude Squad の Kill）
3. 作業ツリーの置き場: リポジトリの中・ホームの下・一時ディレクトリ・設定
4. 道具が作業ツリーを受け持つか: 受け持つ（大半）／エージェントに任せる（cmux）
5. 単位の階層: 1つの workspace に会話を複数（Conductor・Vibe Kanban）か、1セッション＝1行（Claude Squad・Claude Code）

## 名前の材料

- 束ねる単位の呼び名は workspace が最多（Conductor・Vibe Kanban・cmux・Xum）、次が session / instance
- 一覧の画面に名前を付けているのは Claude Code の agent view だけ。fleet・board は一次情報に出てこなかった
- 同じ指示を複数へ一斉に送る機能は、どの道具の一次情報にも無かった
