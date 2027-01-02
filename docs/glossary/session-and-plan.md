# 用語集: セッション・プラン・transcript

ステータス: **正典**。入口は `docs/glossary.md`（用語集の方針と、子のファイルの一覧）。

責務: セッションとその目印・要約・休止、仕事モードの常設の規約、契約のプランと使える量、コンテキストウィンドウの内訳、transcript の用語を持つ。
読む時: セッション・プラン・使用量・transcript を指す語の表記に迷ったとき。
直す時: この範囲の用語を足す・識別子を変えるとき（用語はこの子に足し、親には足さない）。

## 会話の駆動

### セッション

- **英語識別子**: `session`
- **定義**: SDK の `query` 1つ。**tsukumo のプロセスはセッションレジストリで番号つきで持つ**（休止中は `query` が0個で、次の依頼で同じセッションを `resume` で起こす。下の「休止」）
- **注記**: **加えたときとキャラクターの切り替えは新規のセッションから始まり、前のセッションへは切り替え画面から戻る**（セッションレジストリから戻す件だけは続きから始まる。`docs/requirements.md` 4.8。鍵は同じリポジトリと、
  tsukumo が `tagSession` で付けた印のパックとモード。**印はキャラクターパックごと・
  雑談かどうか・レジストリの番号ごとに違う**（`tsukumo:<パック名>@1` と
  `tsukumo:<パック名>:chat@1`。**末尾の `@` から先が目印で、中身はレジストリの番号**。古い印ではビューのポート番号で、
  そのまま読む。コード上は `SessionMark.markNumber` / `SessionChoice.markNumber`）ので、
  セッションはキャラクターとモードと目印で分かれる）。
  切り替え先の一覧は、同じパック・モードのセッションの全件を新しい順に並べたもの。
  起こすたびと、利用者のピンの操作が通ったとき・新規のセッションが印で初めて一覧に載ったとき・Claude が付けた題を書けたときに流し直す（ターンのたびには引き直さない）
- **避ける言い方**: 会話、スレッド、コンテキスト

### セッションレジストリ

- **英語識別子**: `SessionRegistry`（保存先は `$TSUKUMO_HOME/session-registry.json`、その1行は `SavedSession`）/ `SessionSlot`（レジストリの中のセッションの番号）/ `SessionRestoration`（保存から戻す途中か、戻せなかった件）/ `RegistrySeal`（起こし直しで引き継ぐあいだ、加える・閉じるを断る封）
- **定義**: 常駐のサーバが全セッションを番号つきで持つ持ち物。番号から1つずつの `SessionManager` を引く
- **注記**: 番号はレジストリの中で空いている最小の正の整数で、claude のセッションの ID とは別。行の並びは加えた順で、状態では動かさない。
  印の目印と部屋の名前は、この番号から決まる。
  保存するのは番号・cwd・パック・モード・claude のセッションの ID・並びの順だけで、会話の本文も端末の環境も持たない。次の起動で全件を同じ番号に戻す
  （`docs/architecture/session-restore.md`「レジストリの保存と復帰」）。
  決定は `docs/architecture/adr/0174-resident-server-holds-all-sessions.md`「論点 3」
- **避ける言い方**: セッションの台帳（ADR 0174 の本文が書いた時点の語。「台帳」は件数の台帳などほかの持ち物にも使い、紛れる）、セッションの一覧（切り替え画面の一覧と紛れる）、スロット

### セッションの作業場所

- **英語識別子**: `SessionWorkplace`
- **定義**: セッションを作るときに1回決まる、そのセッションの claude が動く場所。作業先の cwd と、claude の子プロセスへ引き継ぐ端末の環境を持つ
- **注記**: Beads の印・成果・地図・ワークフローの設定・`HEAD`・アーカイブの `project`・着手中のタスクの読み手と、起動先のパック（`characters/local`）の読みは、この cwd から作る。
  サーバに1つの値（時計・駆動の種類・会話のアーカイブの口・使い捨ての問い合わせの足跡）は `WiringContext` が持ち、ここには入れない
  （`docs/architecture/adr/0174-resident-server-holds-all-sessions.md`「論点 3」）
- **避ける言い方**: セッションのコンテキスト（コンテキストウィンドウと紛れる）、ワークスペース（Beads の workspace と紛れる）

### セッションの概況

- **英語識別子**: `SessionOverview`
- **定義**: サイドバーの行に出す1セッションの様子。状態の語・今のフェーズ・最新のセリフ・答え待ちの問いと許可・失敗の理由・キャラクターの名前と顔と差し色・作業ツリー・時間・claude の子の様子（`claude`。動作・休止・終了のどれか）を持つ
- **注記**: 常駐のサーバがメモリの状態から組み、全セッションぶんをページへ流す。ディスクには書かない。
  切り替え画面に配る「セッションの要約」（`SessionDigest`）とは別（`docs/architecture/adr/0174-resident-server-holds-all-sessions.md`「論点 4」）
- **避ける言い方**: 要約（`SessionDigest` と紛れる）、ダイジェスト

### 描いているセッション

- **英語識別子**: `ShownSession`（選ぶ口は `selectSlot`、替わった回数は `switchCount`）
- **定義**: タブが会話の画面に描いているセッション。タブごとに1つで、同じタブで開き直すと最後に描いていた番号へ戻る
- **注記**: 替わるのは選んだときではなく、選んだセッションの姿（`hello`）が届いたとき
- **避ける言い方**: 現在のセッション（claude のセッションの切り替えと紛れる）、アクティブなセッション

### 休止

- **英語識別子**: `hibernate`（駆動の契約の口）/ `HibernationCarry`（起こし直すときに渡し直す実行設定）/ `hibernating`（ラッパーの相）/ `createHibernatingDriver`（休止のラッパー）/
  `driver-dormancy-changed`（休止に入った・起きたことを状態へ知らせるイベント）/ `driverDormant`（状態の欄）/
  `watchSessionBudget`（休止の予算の見張り）/ `HibernationStanding`（予算から見た claude の子の姿）/ `MemoryReading`（物理メモリの読み）
- **定義**: 駆動の代（`SessionGeneration`）を閉じずに Claude の子プロセスだけを終わらせ、次の依頼で同じセッションを `resume` で起こすまでの状態。
  止めない場合（ターンの進行中・答え待ち・バックグラウンドタスク・予約された再開・起動中と切り替え中）のどれにも当たらない状態が、
  休止までの時間（既定 30 分）続いた部屋が入る。時間の前でも、休止の予算を超えたら、手すきの時間が長い部屋から入る
- **注記**: Windows の「休止状態」（hibernation）と同じ意味で、記憶は transcript に残し、プロセスを落とす。
  休止中も占有の印は残し、画面の状態・使用量の記録・日記の合図は代のまま続く（`docs/architecture/adr/0111-hibernate-idle-session-driver.md`）。
  休止の予算は、起きている claude の子の数の上限（物理メモリの 8 分の 1 を 1 件 256MB で割った数。16GB で 8 件）と、物理メモリの空きの下限（15%。割ったら不足分を 256MB で割った件数を休止する）の両方で、常駐のサーバが 60 秒ごとに見る。
  256MB は claude の子（実測の最大 153MB）と利用者のグローバルの MCP サーバ（約 100MB）の和。止めない場合に当たる部屋は、予算を超えても休止しない。
  休止までの時間が `0` のときと疑似セッションでは、予算も働かない
- **避ける言い方**: 停止（`session-ended` の「終わり」と紛れる）、スリープ（`sleep(ms)` と紛れる）、サスペンド

### 会話の更新

- **英語識別子**: `conversation-renewed`（イベントと記録）/ `loopRenewalOf`（更新してよいかの判定）/ `createLoopRenewalWatch`（進みを持つ見張り）/ `FinishedConversation`（終えた会話1件）/ `resent`（送り直した依頼の印）
- **定義**: 無人のループが1件を終えたターンのあとに、サーバが同じプロセスへ `/clear` を送り、会話が消えたあとに同じ依頼文を送り直すこと。
  セッションのIDは新しくなり、モデル・effort・許可モードと残りの予約は変わらない
- **注記**: 条件と経緯は `docs/architecture/adr/0167-renew-conversation-per-loop-task.md`、順序は `docs/architecture/runtime-flow.md`「依頼」。
  利用者が打った `/clear` はこれに当たらない（`conversation-cleared` だけが流れる）
- **避ける言い方**: リセット、起こし直し（駆動を閉じて起こす `restart` と紛れる）、圧縮（`/compact` と紛れる）

### セッションの占有ファイル

- **英語識別子**: `SessionClaim`（保存先は `$TSUKUMO_HOME/session-claim/<pid>.json`、隣の錠前は `<pid>.lock`）/ `occupiedElsewhere`（切り替え画面の行が別のウィンドウで使用中か）
- **定義**: 動いている tsukumo が、いま持っているセッションのIDを自分の pid と一緒に書き置いたもの。
  ほかの tsukumo はこれを読み、そのプロセスが生きていて持ち主がまだ居るものだけを「別のウィンドウで使用中」とする
- **注記**: 書くのは pid とセッションIDだけ（`docs/requirements.md` 4.8「別のウィンドウで使用中のセッション」）。
  ポートの塞がりと印の目印は使用中の判定に使わない（`docs/architecture/adr/0026-session-claim-file.md`）。
  macOS では、持ち主が占有ファイルを持つあいだ隣の錠前（空のファイル）を握り続け、読む側は錠前を握る者がいない占有ファイルを
  pid が使い回された古いものとして捨てる（`docs/architecture/adr/0125-session-claim-owner-lock.md`）
- **避ける言い方**: セッションの名乗り（旧称）、ロック、使用中フラグ

### ピン留め

- **英語識別子**: `SessionPin`（一覧の行の欄は `SessionChoice.pin`。保存先は `$TSUKUMO_HOME/session-pin/<sessionId>.json`）
- **定義**: 利用者がセッションに挿す印。ピンのセッションは、Claude Code が transcript を消すまで、
  同じパック・モードの切り替え先の一覧に載る
- **注記**: 保存先に書くのは挿した時刻だけ（IDはファイル名。会話の中身は書かない）。transcript は延命しない。
  行の `pin.expiresAt` は transcript の最終更新に `cleanupPeriodDays` 日を足した消える見込みの時刻で、
  transcript が無くなったピンはカタログの読みのときに消す。作業ツリーごとに5件まで
  （`docs/architecture/adr/0122-session-pin-expiry-and-custom-title.md`）
- **避ける言い方**: ブックマーク・お気に入り（ブラウザの機能と紛れる）、固定（列の幅の固定と紛れる）

### セッションの題

- **英語識別子**: `renameSession`（利用者が付ける手続きと、SDK の書き込みの口。検査は `userSessionTitle`）
- **定義**: transcript の `customTitle`。利用者が付けた題も Claude が `report` の `title` で付けた題も同じ欄に入り、
  一覧の見出しの最初の出どころになる
- **注記**: 上限は `MAX_SESSION_HEADING_LENGTH`（24字）。利用者は、左の列のカードの題を押した一覧の選んだ行か、切り替え画面のまとめの鉛筆で付ける。左の列のカードの頭には、いまのセッションの題が出る。
  自動の題へ戻す操作は無い（SDK に題を消す口が無く、自動の題も同じ欄に書く）。
  利用者が付けた題は、そのあとの Claude の題で上書きしない（`docs/architecture/adr/0122-session-pin-expiry-and-custom-title.md`）
- **避ける言い方**: 名前（部屋の名前と紛れる）、タイトル

### やり取りの題

- **英語識別子**: `turnTitle`（`report` の引数と、イベント・記録の欄。過去のやり取りの並びでは `SessionTurnSummary` の欄）
- **定義**: そのやり取りで何が済んだかを書き手が付ける短い題。中断した場合は中断箇所
- **注記**: 上限は `MAX_TURN_TITLE_LENGTH`（20字）で、超えた分は切る。欠けても差し戻さず、通した呼び出しの記録に `missing-turn-title` を残す。
  レポートの保管先には書かない（`docs/architecture/adr/0199-turn-title-field-and-left-column-role.md`）
- **避ける言い方**: セッションの題と混ぜること（セッションの題は `title` で、transcript の `customTitle`）

### 裏方のモデル

- **英語識別子**: `BackgroundModels`（役は `BackgroundModelRole`、同梱の既定は `BUILTIN_BACKGROUND_MODELS`、イベントは `background-models-changed`、コマンドは `setBackgroundModels`）
- **定義**: 会話とは別に tsukumo が裏で起こす使い捨ての問い合わせ4つ（おすすめ・迎えの一言と反応・雑談の記憶の整理・キャラクターの生成）が、役ごとに使うモデル
- **注記**: 覚え先は `~/.tsukumo/state.json`。役ごとに別々に選び、変えると次に起こす問い合わせから効く。新しいセッションの既定（`SessionDefault`）には混ぜない。日記と使い方の見直しは、呼び出し側が会話のいまのモデルを渡すので対象外
- **避ける言い方**: 裏のモデル、バックグラウンドモデル

### 話しかける間合い

- **英語識別子**: `SpeakingPace`（欄は `waitingLine`・`progressNudge`、同梱の既定は `BUILTIN_SPEAKING_PACE`）
- **定義**: キャラクターがいつ話しかけるかの間。待ちの一言を出すまでの間（1分・2分・5分・出さない）と、進み具合の催促を差し込むまでの黙りの間（3分・5分・10分・しない）の2つ
- **注記**: 覚え先は `~/.tsukumo/state.json`。既定は2分・5分。効くのは次に起こすセッションから（起こすときに読んだ値を状態に載せ、歯車で覚え直しても動いているセッションは変わらない）
- **状態の持ち方**: `SpeakingPaceState`（歯車が出す覚えた値 `remembered` と、起こしたときに読んだ待ちの一言の間 `launchedWaitingLine`）。源はイベント `speaking-pace-changed` だけ。歯車からは手続き `setSpeakingPace` で覚える
- **避ける言い方**: 喋る頻度、おしゃべり設定

### 歯車の見た目と演出の設定

- **英語識別子**: `GearPreferences`（欄の名前は `GearPreferenceField` で `appearanceColor`・`appearanceAdjust`・`revealSpeed`・`motionPreference`・`launchSkill`、同梱の既定は `BUILTIN_GEAR_PREFERENCES`）
- **定義**: 歯車で選ぶ5つの値。地・領域・字の色、背景の暗さ・パネルのぼかし・パネルの濃さ、書き上げる演出の速さ、動きを減らす、起動するスキル
- **注記**: 覚え先は `~/.tsukumo/state.json`（欄ごとに読み、欠けた・壊れた欄だけ既定へ畳む）。ポートの違う起動でも同じ値が出る。描き始める前の値は、ページの HTML に焼いたデータの塊から読む（ADR 0076）
- **状態の持ち方**: 源はイベント `gear-preferences-changed`（5欄を丸ごと運ぶ）だけ。歯車からは手続き `setGearPreference` で1欄ずつ覚える
- **避ける言い方**: 見た目の設定ファイル、ローカル設定

### 短縮ID

- **英語識別子**: `shortId`（組み立ては `shortSessionIds`）
- **定義**: セッションのID（UUID）の先頭2字を大文字にしたもの（`FA`）。帯の部屋の名前のラベルと、
  切り替え画面の右の欄に出す。切り替え画面の一覧では、画面に出ている行の中で見出しが重複するときだけ添える（探す欄は、出ていない行も短縮IDで引く）
- **注記**: **並べる中で2字が重なったものだけ3字に伸ばす**（ユーザー決定）。3字でも
  重なるものはそのまま。印（`tagSession`）にも transcript にも書かない、画面だけの呼び名
- **避ける言い方**: セッション番号、略号

### セッションの要約

- **英語識別子**: `sessionSummary`（`report` の引数）/ `sessionRemaining`（`report` の引数。残っていること）/
  `continueRequest`（`report` の引数。続きの依頼の文。任意）/
  `SessionRemaining`（`report` のイベントに写した残り。`none`・`remaining`・`unrecorded`。`remaining` は任意の `request` に `continueRequest` を持つ）/
  `SessionDigest`（切り替え画面に配る1件の中身。残りは欄 `remaining`）
- **定義**: そのセッションでここまでにしたことを claude が書いた数段落。`report` の引数
  `sessionSummary` で変えたいときだけ書かせ（省くと直近5ターンの `conclusion` の1文目の箇条が代わりになる）、切り替え画面が transcript の最後に通った `report` から
  読み戻す。残っていることは要約に書かず、同じ `report` の引数 `sessionRemaining`（無ければ空の文字列。`finished` のときだけ省ける）に書く
- **注記**: **tsukumo は要約を別の場所に書き出さない**（transcript のツールの入力に残るだけ）。
  切り替え画面に配る1件の中身（`SessionDigest`）は要約・残り・依頼の数・最後のセリフの4つで、選んだ
  1件ぶんだけ手続き `sessionDigest.read` で取りに来る（左の列のカードの題を押した一覧で、行の下に開くまとめも同じ中身。取りに行く部品は `features/session-switcher/` にある）。依頼の1行目・結論の1文・やり取りの題・最後に通った `report` の呼び出しの ID の並び（`SessionTurnList`）は
  この中身に入れず、手続き `sessionDigest.turns` が別に返す。一覧に載ったセッションといま出している
  セッション以外のIDは読まない。通った `report` がまだ無いセッションは「要約はまだ無い」になる。
- **避ける言い方**: あらすじ（雑談の記憶のほう）、見出し（SDK の `summary`。1行の題）

### セッションごとのレポートの索引

- **英語識別子**: `SessionReportSummary`（1セッション分。組み立ては `sessionReportIndex`、手続きは `sessionReport.list`）
- **定義**: 保存した最終レポートを、セッションごとに1件へまとめたもの。持つのは、最後に保存した時刻・タスクの番号・
  最後のタスクの題・最後のレポートのID・件数と、SDK の一覧にそのセッションがあるか（`standing`）
- **注記**: 結論の文も会話の中身も入れない（`docs/coding-standards/conversation-content.md`「会話内容の扱い」）。いまのリポジトリのレポートだけをまとめる。
  保存先は持たず、切り替え画面を開くたびに、保存したレポートの一覧から組む
- **避ける言い方**: レポートの一覧（レポートの画面の一覧と紛れる）、セッションの要約（`report` の引数 `sessionSummary` のほう）

### セッションドライバ

- **英語識別子**: `SessionDriver`（型。機能のディレクトリは `session-driver/`）
- **定義**: SDK を起動し、届いたイベントを tsukumo 内部の型に変換するモジュール。
  原則2の「受け取る」層にあたる
- **注記**: ここに表示の都合を持ち込まない。何をどう出すかは「決める」層の仕事
- **避ける言い方**: セッション駆動（旧称）、ランナー、ブリッジ、クライアント

### 受付

- **英語識別子**: `taskIntake`（機能のディレクトリは `task-intake/`。手続きの束は `serverContract.taskIntake`）
- **定義**: あとでやる依頼の文を預かり、セッションの会話を止めずにドラフトの課題へ登録する機能
- **注記**: 手続きの「受け付け」（呼び出しを断らずに通すこと）とは別の語。作業先の候補と、登録が完了していない依頼を持つ
- **避ける言い方**: 受け付け、タスクの投函

### 常設の規約

- **英語識別子**: `WORK_RULE_PROMPTS`
- **定義**: 仕事モードの `systemPrompt` の append で、人格と姿の節のあとに毎回載る規約の文面の並び
- **注記**: 記憶の読み戻し（`workMemoryPromptParts`）と雑談の作法（`CHAT_MANNER_PROMPT`）は含まない

### プラン

- **英語識別子**: `plan`
- **定義**: 契約の段と枠（`Max 20x` / `Pro` など）。出どころは2つあり、**Claude Code 自身の記録
  （`CLAUDE_CONFIG_DIR`、無ければ `~` の `.claude.json` の `oauthAccount`）を先に見る**
- **注記**: **SDK の `accountInfo()` が返す `subscriptionType` は契約の段と合わないことがある**
  （Max の契約でも `"Claude Pro"` を返す実測がある）。記録は段（`claude_max`）と枠
  （`default_claude_max_20x`）を別々に持つので、そちらから組み立てられるならそれを使い、
  **組み立てられないときだけ SDK の値へ落ちる**（決めるのは `src/server/session-driver/core/plan.ts`）。
  **知らない綴りは訳さない**（勝手な名前を付けると、画面の値が実態と違っていても気づけない）。
  どちらからも決まらなければ画面に何も出さない。`email` / `organization` はここに含めない
  （駆動の外へ出さない。会話内容の扱いと同じ考え方）
- **避ける言い方**: サブスクリプション、契約種別、ティア

### 利用上限

- **英語識別子**: `rateLimit`（型は `src/shared/session-driver/rate-limit.ts` の `RateLimit`、状態は
  `SessionState.rateLimit`、イベントは `rate-limit-changed`）
- **定義**: claude.ai の契約で使える量の枠（5時間枠・7日間枠など）に達した、という状態と、
  いつ戻るか。SDK の `rate_limit_event` が運ぶ
- **注記**: 入力欄の経過時間の行に出す（`docs/architecture/display/input-box.md`「入力欄」）。「近い」
  （`allowed_warning`）は出さない——枠の残り具合は**プラン使用量**がサイドバーで出す。API キーで
  使っているときは届かない。**プランとは別のもの**（プランは契約の段、利用上限はその段で決まる
  枠に達したかどうか）
- **避ける言い方**: レートリミット、クォータ、制限

### 使用量

- **英語識別子**: `usage`（サーバと shared の機能のディレクトリ）
- **定義**: tsukumo が手元で数えて出す、使い方の量の総称。**トークン消費**・**コンテキストの内訳**・
  **プラン使用量**・**進行の計測値**と、それを見て減らし方を出す**見直し**の5つを指す
- **注記**: 診断ログ（不具合の足跡）と使い捨ての問い合わせの記録は使用量に入れない
- **避ける言い方**: 利用状況、メトリクス

### プラン使用量

- **英語識別子**: `planUsage`
- **定義**: 5時間枠・7日間枠と、モデルごとの7日間枠（Fable など、サーバが知らせた分）それぞれの、いまの使用率（0〜100 の百分率）と戻る時刻。Agent SDK の
  `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET()` が返すもので、中身は Claude Code の
  `/usage` と同じ（`docs/research/plan-usage.md`）
- **注記**: サイドバーの下端の帯に枠ごとの目盛りで出し、押すと開く面のコンテキストのカードの下で、再読み込みのボタンで取り直す
  （`docs/architecture/display.md` 4.2「各表示物」のサイドバー）。知らせを待たずに取りに行く点が**利用上限**と
  違う。claude.ai の契約でないときは取れない
- **避ける言い方**: 利用枠（旧称）、クォータ、残量、レート

### コンテキストの内訳

- **英語識別子**: `contextUsage`
- **定義**: いまのセッションが**コンテキストウィンドウ**をどう使っているかを分類ごとに割った数。Agent SDK の
  `getContextUsage()` が返すもので、中身は Claude Code の `/context` と同じ
- **注記**: **ここでの「コンテキスト」はコンテキストウィンドウのこと**で、セッションの言い換えではない
  （セッションの「避ける言い方」としての「コンテキスト」とは別の語）。**分類は `kind`
  （`used` / `free` / `buffer` / `deferred`）で判定し、`name`（英語の表示名）では判定しない**
  — 知らない `name` は訳さずそのまま出す。**入るのはメモリファイルのパス・スキル名・MCP
  ツール名だけ**で、会話の文面は入らない（メッセージは数だけ）
- **避ける言い方**: コンテキスト使用量、コンテキストウィンドウ、トークン残量

### transcript

- **英語識別子**: `transcript`
- **定義**: Claude Code がセッションごとに書き出す JSONL ファイル。1行1イベントで、
  `~/.claude/projects/<プロジェクトスラッグ>/<session-id>.jsonl` にある
- **注記**: **ユーザーの生の会話ログである**。扱いの制約は
  `docs/coding-standards.md`「会話内容の扱い」が正典。**SDK のイベントも同じ扱い**
- **注記**: SDK で動かしても transcript は書かれる。**セッションの復元では、ここを正典として
  読み直す**（`docs/requirements.md` 4.8。tsukumo 側にコピーは作らない。transcript に残らない入力の種類とターンの終わり方だけを「入力の記録」に持つ。以前の
  「もう読まない」はこの決定で覆った）
- **避ける言い方**: ログ、履歴、JSONL（ファイル形式を指したいときだけ「JSONL」と言う）

### 入力の記録

- **英語識別子**: `InputLedger`（保存先は `$TSUKUMO_HOME/input-ledger/<sessionId>.jsonl`。駆動の側で組むのは `InputLedgerIntake`、入力の種類は `LedgeredInputKind`）
- **定義**: tsukumo が送った入力の種類（依頼・補足メッセージ・送り直した依頼・進みの差し込み）と、ターンの終わり方を、送った
  `SDKUserMessage` の `uuid` を鍵に持つ記録。組み直しは transcript に残らないこの2つをここから引く
- **注記**: 持つのは uuid と決まった語だけで、本文は持たない（`docs/architecture/conversation-safety.md`
  「会話内容と安全」）。記録の無い入力は、本文のラッパー（`<tsukumo-aside>`・`<tsukumo-progress>`）で見分ける
- **避ける言い方**: 入力ログ、送信履歴、キャッシュ

### プロジェクトスラッグ

- **英語識別子（予定）**: `projectSlug`
- **定義**: transcript の保存先を決めるために、cwd をスラッグ化したディレクトリ名
- **注記**: **方針転換で役目を終えた語。** transcript を読まなくなり、追従先を
  探す必要も無くなった（`docs/history/decision.md`「追従先は自前でスラッグ化せず、hookが書いた
  パスを読む」に経緯がある）。スラッグはセッションごとでなく cwd（プロジェクト）ごとに決まるので、
  識別子に合わせて「セッション」を「プロジェクト」に改めた
- **避ける言い方**: セッションスラッグ（旧称。スラッグはセッションごとでなく cwd ごとに決まる）
