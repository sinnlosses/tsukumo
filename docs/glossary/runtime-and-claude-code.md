# 用語集: 実行構成と Claude Code 側の仕組み

ステータス: **正典**。入口は `docs/glossary.md`（用語集の方針と、子のファイルの一覧）。

責務: tsukumo がどこで何として動くか（ホスト・部屋・チェックアウトなど）と、Claude Code 側の仕組み（hook・statusline・output style）の用語を持つ。
読む時: 実行の構成や、Claude Code 側の仕組みを指す語の表記に迷ったとき。
直す時: この範囲の用語を足す・識別子を変えるとき（用語はこの子に足し、親には足さない）。

## 実行構成

### サイドカー

- **英語識別子**: 使わない
- **定義**: **方針転換で役目を終えた語。** Claude Code とは別のペインで常駐し、
  transcript と状態ファイルを読んでビューを配るプロセスを指していた
- **注記**: いまの tsukumo は Claude Code を**動かす側**であって、横で覗くプロセスではない。
  **プロセスそのものを指したいときは「tsukumo」と書く**
- **避ける言い方**: **「サイドカー」を現在の説明に使わない**（経緯を語るときだけ使ってよい）

### ペイン

- **英語識別子**: `pane`
- **定義**: ターミナルの分割された1区画
- **注記**: **tsukumo はもうペインを分割しない**。画面は1枚のページに収まり、
  ターミナルのペインは tsukumo を起動する1つで足りる。tmux は未導入で、前提にもしない
  （1枚のページにまとめた経緯は `docs/architecture/adr/0018-single-page-view.md`）

### サイドバー

- **英語識別子**: `sidebar`
- **定義**: 画面レイアウトの右上に置く、幅の狭いビュー。会話ではなく「その他情報」を出す
  （`docs/requirements.md` 4.7）
- **注記**: 中身は上から **(1) タスク一覧 (2) セッション情報** の2区画
  （`docs/architecture/display.md` 4.2）。コンテキスト使用量は出さない。**「いま何をしているか」の区画は
  帯の「いまの作業」へ移した**（`docs/architecture/screen-design.md` 13.9）
- **注記**: **雑談中は中身が差し替わる**: 上から **プロフィール・最近の話題・
  覚えていること・セッション** の4段で、タスク一覧は出さない（`docs/architecture/screen-design.md` 13.7「雑談のときの
  サイドバー」）
- **注記**: **レポートやセリフはここに出さない**（同じものを2箇所に出さないため）
- **注記**: **中くらいのビューポート幅（761〜1100px）では柱（英語識別子 `rail`。CSS は `layout-rail`）に畳む**。
  柱のボタンを押すと、サイドバーがメインビューの上に重なって開く（`docs/architecture/screen-design.md` 13.4）
- **注記**: **狭い画面（760px 以下）では出さず、区画は引き出しのタブに入る**（タスク一覧は「タスク」、
  雑談の4段は「話題」、目盛りとプラン使用量は「使用量」。`docs/architecture/screen-design.md` 13.9「狭い画面（760px 以下）」）
- **避ける言い方**: 情報パネル、ステータスペイン、HUD

### セッションのサイドバー

- **英語識別子**: `SessionSidebar`（置き方は `SessionSidebarPlacement`。`none` / `beside` / `dock` / `folded` / `overlay`）
- **定義**: 本体のページの左に置く、レジストリの全セッションの行をリポジトリの群に並べた領域。行を押すと、会話の画面に描くセッションが替わる。
  作業ツリーの作成と削除もここから行う
- **注記**: 会話の画面の右の「サイドバー」（`sidebar`）とは別の領域。狭いほうの画面では引き出しになる
  （`docs/architecture/screen-design/session-sidebar.md`「置き方と段」）
- **避ける言い方**: 左のサイドバー、セッションの一覧（切り替え画面の一覧と紛れる）

### セッションのドック

- **英語識別子**: `SessionDock`（置き方は `SessionSidebarPlacement` の `dock`）
- **定義**: 並べると本文の列が狭くなりすぎる窓で、セッションのサイドバーの代わりに左端へ置く、セッションごとの顔を縦に並べた細い領域。
  顔を押すとそのセッションを選び、開くボタンでサイドバーの全体を会話の画面の上に重ねて開く
- **注記**: 出す条件・寸法は `docs/architecture/screen-design/session-sidebar.md`「置き方と段」
- **避ける言い方**: 顔の柱（単独の「柱」は会話の画面の右の `rail` を指す）、顔の列（会話の画面の3列と紛れる）

### サイドバーの群

- **英語識別子**: `SidebarGroup`（行は `SidebarGroupRow`。`session` / `vacant` / `creation` / `lane`）
- **定義**: セッションのサイドバーの行をリポジトリごとに束ねたまとまり。中の行は作業ツリーの順に並ぶ
- **注記**: 並ぶのは、一覧に加えたプロジェクト（`ProjectList`。[ADR 0186](../architecture/adr/0186-project-headed-sidebar-and-icon-column.md)）のリポジトリ。
  git の外の cwd は「ほかのディレクトリ」の群に入る
- **避ける言い方**: フォルダ

### セッションの無い作業ツリー

- **英語識別子**: `SidebarVacantRow`（サイドバーの行）
- **定義**: 群のリポジトリの作業ツリーのうち、レジストリのどのセッションも作業場所にしていないもの。群の中の1行として並ぶ
- **避ける言い方**: 部屋なし、空きの作業ツリー

### 作業ツリーのレーン

- **英語識別子**: `WorktreeLane`
- **定義**: tw がタスクの並列の着手のために作り、マージか解放で消す作業ツリーと、そのタスク・状態の組（`tw status --lanes` の1行）
- **注記**: 持ち主は tw で、画面からは作らず消さない。会話のレーン（`Lane`。`docs/glossary/delegation.md`）は委譲の並列の列で、別のもの
- **避ける言い方**: レーン（会話のレーンと紛れる所で単独で使うこと）

### 作業ツリーの進行中の操作

- **英語識別子**: `WorktreeActivity`（`opening` / `creating` / `creation-failed` / `removing`）
- **定義**: 作業ツリーのパス1つについて、サーバがいま行っている操作（セッションを起こす・作る・消す）と、作成の失敗の記録
- **注記**: パスごとに1つの値だけを持ち、加える・作る・消すはどれも占有してから進む
- **避ける言い方**: ロック、ジョブ

### 作業ツリーの検査

- **英語識別子**: `WorktreeInspection`
- **定義**: 作業ツリーを消す前に読む5つ（開いているセッション・未コミットの変更・既定のブランチに無いコミット・ブランチ・サブモジュール）の結果
- **注記**: 画面に出したあと、消す頼みを受けたときとセッションを閉じたあとにも検査し直す
- **避ける言い方**: 確認、チェック

### 会話の画面の段

- **英語識別子**: `ConversationTier`（`wide` / `rail` / `phone`。`:root` の `data-conversation-tier`）
- **定義**: 会話の画面の並び（3列・サイドバーを柱に畳む・狭い画面）。セッションのサイドバーを引いた残りの幅で決まる
- **避ける言い方**: ブレークポイント（ビューポートの幅だけで決まるように読める）

### ホスト

- **英語識別子**: `host`
- **定義**: tsukumo のページを出す相手。cmux（埋め込みブラウザのタブ）・macOS の既定のブラウザのどちらか。
  ページ自体は「どのホストでも動く Web アプリ」として作る。**頼む仕事はビューを見せること
  （`showView`）とファイルを開くこと（`openFile`）、持つホストにだけ頼むタブの知らせ（`noticeView`）とビューを前に出すこと（`bringViewToFront`）だけ**で、それ以外の依存は持たない
  （`docs/architecture/adr/0011-separate-shell-and-app.md`・`docs/architecture/adr/0123-cmux-view-notice.md`）
- **注記**: ホストに依存する操作は1つのポート（`src/server/host/core/host.ts`）の裏に置き、実装は
  アダプタ（`src/server/host/adapter/cmux-host.ts`・`browser-host.ts` と、何も開かない `none-host.ts`）に閉じ込める。
  どれを使うかは `TSUKUMO_HOST`（`cmux` / `browser` / `none`）で選び、未設定・知らない値なら cmux の中（`CMUX_WORKSPACE_ID` がある）は `cmux`、そうでなければ `browser`
  （`docs/architecture/adr/0015-single-host-port.md`。「アダプタ」の項は「通信（移行後）」にある）
- **注記**: **「Claude Code」とは別のもの**。Claude Code は CLI を指す
- **避ける言い方**: 箱（ホストに統合した旧称）、端末環境、プラットフォーム、シェル、コンテナ（別の意味に取られる）、ラッパー

### Claude Code

- **英語識別子**: 使わない（コード上に Claude Code を指す識別子は現れない）
- **定義**: Claude Code の CLI そのもの。**tsukumo から見て、SDK が子プロセスとして起こす側**
  （以前はこちらが親で、transcript を書き出す側だった）
- **避ける言い方**: 本体（Claude Code の旧称。「本体のチェックアウト」は別の意味で、チェックアウトの項にある）、親、ホスト、メイン

### 部屋

- **英語識別子**: `room`（名前は `roomName(slot)`。`src/browser/domain/room.ts`）
- **定義**: レジストリのセッション1件の居場所。**番号（`SessionSlot`）1つが部屋1つ**で、
  同じディレクトリで2件めを加えると別の部屋になる
- **注記**: 名前は和の色名12個を番号の順に割り当てたもの（1番が「空色の間」。
  `docs/architecture/screen-design.md` 13.9）で、**13番から先は番号をそのまま名乗る**。
  **名前は画面（帯の左端とサイドバーの行）のためだけのもので、セッションの目印は番号のまま**。
  帯の主の字は作業ディレクトリの名前（`repository.projectName`）で、部屋の名前はその右の補足の字。
  キャラクターの持ち物ではないので、語彙はパックの定義ファイルではなくコード側にある。
  **切り替え画面の行には出さない**（一覧は部屋で絞らず、部屋は加えた順の番号なので
  行の見分けに使わない。行を見分けるのは作業ツリーの名前と短縮IDと SDK の見出し。
  `docs/architecture/screen-design.md`「切り替え画面」）
- **避ける言い方**: ルーム、ワークスペース、インスタンス

### 常駐のサーバ

- **英語識別子**: `ServerStanding`（錠前と所在から読んだ有無。`src/server/resident/`）/ `server-location.json`（所在）/ `server-log/`（ログの置き場。所在とログは `$TSUKUMO_HOME` の下）
- **定義**: `TSUKUMO_HOME` ごとに1つだけ動き、セッションレジストリで全セッションを持つ tsukumo のプロセス。本体のチェックアウトの `tsukumo` が端末から切り離して起動する
- **注記**: ページのタブを閉じても止まらず、止まるのは「止めて終わる」・`tsukumo --stop`・OS のログアウトのときだけ
  （`docs/architecture/adr/0174-resident-server-holds-all-sessions.md`「論点 1」「論点 2」）
- **避ける言い方**: デーモン、バックエンド

### サーバの引き継ぎ

- **英語識別子**: `ServerHandover`（段取り。`src/server/resident/core/server-handover.ts`）/ `successor`（後継のサーバ）/ `predecessor`（前のサーバ）/ `restartServer`（頼む手続き）
- **定義**: 「起こし直す」で、動いている常駐のサーバが、組み立て直した後継のサーバへ待ち受け・起動トークン・錠前・セッションレジストリを渡して入れ替わること
- **注記**: 後継が待ち受けるまでは前のサーバが動き続け、失敗したら引き継がない。画面では「起こし直す」と書く。
  セッションの駆動を起こし直すこと（キャラクターやセッションの切り替え）とは別
- **避ける言い方**: 再起動（止めてから起動する意味に取られる）、ホットリロード

### 新しい版

- **英語識別子**: `hasNewVersion`
- **定義**: 常駐のサーバのチェックアウトの `HEAD` が、サーバを起動したときのコミットより先へ進んでいること。サイドバーの下端に出し、「起こし直す」を添える
- **注記**: 起動したときのコミットが `HEAD` の祖先でなければ（枝を替えた・戻した）、新しい版とは言わない
- **避ける言い方**: 更新、アップデート

### 開発用のインスタンス

- **英語識別子**: `development`（`LaunchKind`。`src/server/checkout/`）/ `~/.tsukumo/dev/<チェックアウトの名前>/`（`TSUKUMO_HOME` を渡さないときのホーム）
- **定義**: 本体でないチェックアウトの `bin/tsukumo`・`pnpm run start`・`pnpm run dev` と疑似セッションが、常駐のサーバとは別に前面で動かす1セッションの tsukumo
- **注記**: ポートは空きポートで、常駐のサーバのセッションレジストリ・所在・錠に触れない。ホームには本体のホームからキャラクターのパックと設定のファイルだけを写し、会話のアーカイブ・あらすじ・記憶は写さない。
  本体のホームのセッションの占有は、読むだけで照らす
  （`docs/architecture/adr/0174-resident-server-holds-all-sessions.md`「論点 6」）
- **避ける言い方**: 開発サーバ（Vite の開発サーバと紛れる）、部屋

### チェックアウト

- **英語識別子**: `checkout`（`src/server/checkout/`）
- **定義**: tsukumo のリポジトリの作業ツリー1つ。リポジトリの主の作業ツリー（`git worktree list` の先頭）が**本体のチェックアウト**で、
  `tsukumo-N` の作業ツリーもそれぞれチェックアウト
- **注記**: グローバルの `tsukumo` は本体のチェックアウトの `bin/tsukumo` で、どこで打っても常駐のサーバへの入口になる。
  ほかのチェックアウトの `bin/tsukumo` は開発用のインスタンスになる。
  切り替え画面の行に出る**作業ツリーの名前**（`SessionChoice.worktree`）は、セッションの `cwd` の
  末尾のディレクトリ名（無ければ `gitBranch`）で、tsukumo のリポジトリに限らず同じリポジトリの作業ツリーを指す
- **避ける言い方**: ワークツリー（`git worktree` の語を指すときだけ使う）、クローン

### Beads アダプタ

- **英語識別子**: `beadsTask`（`src/server/**/adapter/` の Beads を読むファイルに置く）
- **定義**: Beads の課題を、組み込みの欄（ID・題・状態・依存・作った時刻と閉じた時刻・`external_ref`・`labels`・
  `description`・`acceptance_criteria`・`notes`）と、metadata の `difficulty`（`haiku`・`sonnet`・`opus`）・
  `loopable`（`Y`・`N`。無い・不正なら無し）だけからタスク一般の形（`TaskSummaryItem`・`DoneTask`。
  `src/shared/repository/task-summary.ts`）へ写す境界。状態は `open` → todo・`in_progress` → doing・
  `deferred` → hold・`closed` → done に写し、ほかの値は生のまま
- **注記**: 属性は metadata の2つに限り、label からは読まない。タスク一般の形は属性を `difficulty`・`loopable` の2欄で持つ（おすすめの選びには使わない）。
  ラベルは字のまま並べるだけで解釈せず、担当（`assignee`）は読まない。特定のスキルが課題に足した独自の状態・本文の節の書式・ID の書き換えは読まない
  （`docs/architecture/adr/0024-no-skill-dependency.md`）。一覧・成果・おすすめは写したあとのタスク一般の形だけを読む
- **避ける言い方**: Beads の読み口（Beads アダプタの旧称）、task-model 方式（スキルの名前で、tsukumo はスキルの規則を写さない）、Beads の形

### エピック

- **英語識別子**: `TaskEpic`（子の件数つきは `TaskEpicProgress`。`src/shared/repository/task-summary.ts`）
- **定義**: タスクを束ねる Beads の型 `epic` の課題。タスクは `parent-child` の依存で0か1つのエピックに属する
- **注記**: エピックは一覧の行にも終えたタスクにも数えない。label からは読まない
  （`docs/architecture/workflow-contract/config-and-beads.md`「Beads の欄」）

## Claude Code 側の仕組み

### hook

- **英語識別子（予定）**: `hook`
- **定義**: Claude Code が特定のイベント（`SessionStart` / `PreToolUse` / `Stop` など）で
  実行する外部コマンド
- **注記**: **tsukumo は hook を使わない**。状態はすべて SDK のイベントで届く。
  以前は状態ファイルを書くために使っていた
- **注記**: hook の stdout はエスケープされてテキスト扱いになるため、そこから描画はできない
  （`docs/requirements.md`「3. 技術制約」）。登録先の `~/.claude/settings.json` は
  利用者のほかの道具のエントリがあるので、**上書きせず、既存のエントリを壊さず追記する**

### statusline

- **英語識別子（予定）**: `statusline`
- **定義**: Claude Code の入力欄下に出る1行の表示。ここに小さいマスコットを出すのが案B
- **注記**: `~/.claude/settings.json` の statusLine には利用者のほかの道具の設定があるので上書きしない。優先度は低く、MVPには含めない

### output style

- **英語識別子**: 使わない
- **定義**: Claude Code の応答の人格・口調を定義する設定。実測環境では `Asuna` が有効
- **注記**: **`speak` を呼ぶタイミングの規約もここに書く**（`docs/architecture/display.md` 4.2）
- **注記**: **人格は毎ターン `systemPrompt` の append として渡っている**
  （`src/server/session-driver/adapter/sdk/sdk-driver.ts` が `{ type: "preset", preset: "claude_code", append }` を組む）。
  スパイクで確かめてあり、未決ではない
